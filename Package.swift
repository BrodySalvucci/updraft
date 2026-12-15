// swift-tools-version: 6.0
import PackageDescription
let package = Package(
    name: "Updraft",
    platforms: [.macOS("26.0")],
    dependencies: [.package(url: "https://github.com/FluidInference/FluidAudio.git", exact: "0.18.7")],
    targets: [.executableTarget(name: "Updraft", dependencies: [.product(name: "FluidAudio", package: "FluidAudio")], path: "Sources/Updraft", swiftSettings: [.swiftLanguageMode(.v5)])]
)
