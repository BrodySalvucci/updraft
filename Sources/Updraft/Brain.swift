import Foundation

struct ToolResult {
    var content: [[String: Any]]
    var isError = false
    static func text(_ s: String, error: Bool = false) -> ToolResult {
        ToolResult(content: [["type": "text", "text": s]], isError: error)
    }
}

/// Keeps one `claude` process open and talks newline-delimited JSON to it. Claude's
/// tools are served back over the same pipe, so there is no socket and no API key.
@MainActor
final class Brain {
    var onDelta: (String) -> Void = { _ in }
    var onMessageStart: () -> Void = {}
    /// Tool input as it is being written, so steps can run before the call is complete.
    var onToolStart: (String) -> Void = { _ in }
    var onToolJSON: (String) -> Void = { _ in }
    var onBlockEnd: () -> Void = {}
    var onTurnEnd: (String?) -> Void = { _ in }
    var onExit: (String) -> Void = { _ in }
    var handleTool: (String, [String: Any]) async -> ToolResult = { _, _ in .text("unavailable", error: true) }

    private var process: Process?
    private var input: FileHandle?
    private var generation = 0
    private var stderrTail = ""
    var isRunning: Bool { process?.isRunning ?? false }

    nonisolated static func findCLI() -> String? {
        let home = NSHomeDirectory()
        return ["\(home)/.local/bin/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude", "\(home)/.claude/local/claude"]
            .first { FileManager.default.isExecutableFile(atPath: $0) }
    }

    /// Drops API credentials so usage always goes to the signed-in Claude plan.
    nonisolated static func environment() -> [String: String] {
        var env = ProcessInfo.processInfo.environment.filter {
            !$0.key.hasPrefix("ANTHROPIC_") && !$0.key.hasPrefix("CLAUDE")
        }
        env["PATH"] = "\(NSHomeDirectory())/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        env["ENABLE_TOOL_SEARCH"] = "false"
        env["MAX_THINKING_TOKENS"] = "0"       // act at once
        return env
    }

    func start(model: String, systemPrompt: String) throws {
        stop()
        guard let cli = Self.findCLI() else { throw UpdraftError("Claude Code isn't installed on this Mac.") }
        generation += 1
        let gen = generation
        let p = Process()
        p.executableURL = URL(fileURLWithPath: cli)
        p.arguments = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
                       "--include-partial-messages", "--model", model, "--effort", "low", "--tools", "",
                       "--strict-mcp-config", "--mcp-config", #"{"mcpServers":{"mac":{"type":"sdk","name":"mac"}}}"#,
                       "--allowedTools", "mcp__mac", "--permission-mode", "dontAsk", "--setting-sources", "",
                       "--no-session-persistence", "--system-prompt", systemPrompt]
        p.environment = Self.environment()
        p.currentDirectoryURL = Store.folder
        let stdin = Pipe(), stdout = Pipe(), stderr = Pipe()
        p.standardInput = stdin; p.standardOutput = stdout; p.standardError = stderr
        stderrTail = ""
        stderr.fileHandleForReading.readabilityHandler = { h in
            let d = h.availableData
            if d.isEmpty { h.readabilityHandler = nil; return }
            let s = String(decoding: d, as: UTF8.self)
            Task { @MainActor [weak self] in
                guard let self, gen == self.generation else { return }
                self.stderrTail = String((self.stderrTail + s).suffix(600))
            }
        }
        let lines = AsyncStream<Data>.makeStream()
        var buffer = Data()
        stdout.fileHandleForReading.readabilityHandler = { h in
            let d = h.availableData
            if d.isEmpty { h.readabilityHandler = nil; lines.continuation.finish(); return }
            buffer.append(d)
            while let nl = buffer.firstIndex(of: 10) {
                lines.continuation.yield(Data(buffer[buffer.startIndex..<nl]))
                buffer.removeSubrange(buffer.startIndex...nl)
            }
        }
        signal(SIGPIPE, SIG_IGN)
        try p.run()
        process = p
        input = stdin.fileHandleForWriting
        Task { @MainActor [weak self] in
            for await line in lines.stream {
                guard let self, gen == self.generation else { return }
                self.receive(line)
            }
            guard let self, gen == self.generation else { return }
            self.process = nil
            self.onExit(self.stderrTail)
        }
        control(["subtype": "initialize", "sdkMcpServers": ["mac"]])
    }

    func stop() {
        generation += 1
        try? input?.close()
        process?.terminate()
        process = nil; input = nil
    }

    func interrupt() { control(["subtype": "interrupt"]) }

    func send(text: String, jpeg: Data?) {
        var content: [[String: Any]] = []
        if let jpeg { content.append(Self.image(jpeg)) }
        content.append(["type": "text", "text": text])
        write(["type": "user", "message": ["role": "user", "content": content]])
    }

    private static func image(_ jpeg: Data) -> [String: Any] {
        ["type": "image", "source": ["type": "base64", "media_type": "image/jpeg", "data": jpeg.base64EncodedString()]]
    }

    private func control(_ request: [String: Any]) {
        write(["type": "control_request", "request_id": UUID().uuidString, "request": request])
    }

    private func write(_ object: [String: Any]) {
        guard let input, var data = try? JSONSerialization.data(withJSONObject: object) else { return }
        data.append(10)
        do { try input.write(contentsOf: data) } catch { NSLog("Updraft: write failed \(error)") }
    }

    private func receive(_ line: Data) {
        guard let m = try? JSONSerialization.jsonObject(with: line) as? [String: Any], let type = m["type"] as? String else { return }
        switch type {
        case "stream_event":
            guard let e = m["event"] as? [String: Any] else { return }
            switch e["type"] as? String {
            case "message_start": onMessageStart()
            case "content_block_start":
                if let b = e["content_block"] as? [String: Any], b["type"] as? String == "tool_use" { onToolStart(b["name"] as? String ?? "") }
            case "content_block_stop": onBlockEnd()
            default: break
            }
            if let d = e["delta"] as? [String: Any], let j = d["partial_json"] as? String { onToolJSON(j) }
            if let d = e["delta"] as? [String: Any], d["type"] as? String == "text_delta", let t = d["text"] as? String { onDelta(t) }
        case "result":
            let failed = m["is_error"] as? Bool ?? false
            onTurnEnd(failed ? (m["result"] as? String ?? (m["errors"] as? [String])?.joined(separator: " ") ?? "Claude stopped unexpectedly.") : nil)
        case "control_request":
            guard let id = m["request_id"] as? String, let r = m["request"] as? [String: Any] else { return }
            guard r["subtype"] as? String == "mcp_message", let msg = r["message"] as? [String: Any] else {
                write(["type": "control_response", "response": ["subtype": "error", "request_id": id, "error": "unsupported"]])
                return
            }
            let gen = generation
            Task { @MainActor in
                let reply = await self.mcp(msg)
                guard gen == self.generation else { return }
                self.write(["type": "control_response", "response": ["subtype": "success", "request_id": id, "response": ["mcp_response": reply]]])
            }
        default: break
        }
    }

    private func mcp(_ m: [String: Any]) async -> [String: Any] {
        let id = m["id"] ?? 0
        func ok(_ r: [String: Any]) -> [String: Any] { ["jsonrpc": "2.0", "id": id, "result": r] }
        let params = m["params"] as? [String: Any] ?? [:]
        switch m["method"] as? String {
        case "initialize":
            return ok(["protocolVersion": params["protocolVersion"] ?? "2025-06-18", "capabilities": ["tools": [String: Any]()],
                       "serverInfo": ["name": "mac", "version": "1.0"]])
        case "tools/list": return ok(["tools": ToolCatalog.tools])
        case "tools/call":
            let r = await handleTool(params["name"] as? String ?? "", params["arguments"] as? [String: Any] ?? [:])
            return ok(["content": r.content, "isError": r.isError])
        case "ping", "notifications/initialized", "notifications/cancelled": return ok([:])
        default: return ["jsonrpc": "2.0", "id": id, "error": ["code": -32601, "message": "Method not found"]]
        }
    }
}

struct UpdraftError: LocalizedError {
    let message: String
    init(_ m: String) { message = m }
    var errorDescription: String? { message }
}
