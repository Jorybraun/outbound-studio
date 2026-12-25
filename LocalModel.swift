import Foundation
import FoundationModels

// Only reads the prompt from stdin. No tools, account access or network client.
@main struct LocalModel {
    static func main() async throws {
        guard SystemLanguageModel.default.isAvailable else {
            print("unavailable")
            exit(2)
        }
        if CommandLine.arguments.contains("--check") { print("available"); return }
        let data = FileHandle.standardInput.readDataToEndOfFile()
        let request = try JSONDecoder().decode([String:String].self, from:data)
        let session = LanguageModelSession(instructions: request["instructions"] ?? "")
        var sent = ""
        for try await item in session.streamResponse(to: request["prompt"] ?? "") {
            let chunk = String(item.content.dropFirst(sent.count))
            FileHandle.standardOutput.write(try JSONEncoder().encode(chunk))
            FileHandle.standardOutput.write(Data([10]))
            sent = item.content
        }
    }
}
