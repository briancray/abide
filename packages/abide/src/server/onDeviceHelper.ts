// 44.141 — WHERE THE PROGRAM `agent.onDevice` RUNS IS, and the making of it: `abide build` writes it
// among the `.app`'s libraries, signed with them, and `abide dev` makes it at the first turn asked.

import { isDev } from '#shared/isDev.ts'
import { refuse } from '#shared/refuse.ts'

import { config } from './config.ts'
import { ran } from './ran.ts'

/** The program's file name among the `.app`'s libraries. */
export const ON_DEVICE_HELPER = 'abideOnDevice'

const ASKS_FOR_IT = /\bagent\s*\.\s*onDevice\b/
const SERVER_SCRIPT = /<script server\b[^>]*>[\s\S]*?<\/script>/

/**
 * Whether server code under `root` that is not a test names `agent.onDevice`: a Mac app that never asks
 * the on-device model needs no Swift toolchain to build, one whose markup writes about it included.
 */
export async function usesOnDevice(root: string): Promise<boolean> {
    for await (const file of new Bun.Glob('**/*.{abide,ts}').scan({
        cwd: root,
        absolute: true,
    })) {
        if (file.endsWith('.test.ts') || file.includes('/node_modules/'))
            continue
        const text = await Bun.file(file).text()
        const server = file.endsWith('.abide')
            ? (SERVER_SCRIPT.exec(text)?.[0] ?? '')
            : text
        if (ASKS_FOR_IT.test(server)) return true
    }
    return false
}

/** Compiles the program to `path`. Throws what the compiler said. */
export async function buildOnDeviceHelper(path: string): Promise<void> {
    const source = `${path}.swift`
    await Bun.write(source, ON_DEVICE_SWIFT)
    try {
        await ran([
            'xcrun',
            '--sdk',
            'macosx',
            'swiftc',
            '-O',
            '-parse-as-library',
            '-target',
            'arm64-apple-macos27.0',
            source,
            '-o',
            path,
        ])
    } catch (thrown) {
        throw new Error(
            'agent.onDevice needs Xcode 27 or its Command Line Tools to build, for the Swift that reaches Apple’s model.',
            { cause: thrown },
        )
    } finally {
        await Bun.file(source).delete()
    }
}

// One build for every turn asked while it runs.
let making: Promise<string> | undefined

/** The program's path. Refuses 409 where this app carries none. */
export async function onDeviceHelper(): Promise<string> {
    const { ABIDE_LIBRARY_DIR, ABIDE_DATA_DIR } = config.get()
    if (typeof ABIDE_LIBRARY_DIR === 'string' && ABIDE_LIBRARY_DIR !== '') {
        const carried = `${ABIDE_LIBRARY_DIR}/${ON_DEVICE_HELPER}`
        if (await Bun.file(carried).exists()) return carried
    }
    if (!isDev())
        throw refuse(
            409,
            'This app was built without the on-device model. RULEBOOK 44.141.',
        )
    making ??= (async () => {
        const path = `${ABIDE_DATA_DIR}/${ON_DEVICE_HELPER}-${Bun.hash(ON_DEVICE_SWIFT).toString(36)}`
        if (!(await Bun.file(path).exists())) await buildOnDeviceHelper(path)
        return path
    })()
    try {
        return await making
    } catch (thrown) {
        making = undefined
        throw thrown
    }
}

/**
 * 44.141 — the program `agent.onDevice` runs a turn on: Apple's on-device model, which only Swift
 * reaches. One turn to a process, in JSON lines over stdio: the turn in, each call and each piece of
 * the answer out, what each call answered in, and an `end` or a `fail` last.
 *
 * Raw, so Swift's own escapes and interpolation reach the compiler as they are written.
 */
const ON_DEVICE_SWIFT = String.raw`import Foundation
import FoundationModels

typealias Fields = [String: Any]

struct Failure: Error { let kind: String; let message: String }

/** What the process is told and says, a JSON object to a line. */
final class Wire: @unchecked Sendable {
    private let lock = NSLock()
    private var waiting: [String: CheckedContinuation<String, Never>] = [:]

    func say(_ fields: Fields) {
        guard var line = try? JSONSerialization.data(withJSONObject: fields) else { return }
        line.append(10)
        lock.withLock { FileHandle.standardOutput.write(line) }
    }

    func call(_ name: String, _ input: Any) async -> String {
        let id = "toolu_" + UUID().uuidString.replacingOccurrences(of: "-", with: "")
        return await withCheckedContinuation { answered in
            lock.withLock { waiting[id] = answered }
            say(["type": "call", "id": id, "name": name, "input": input])
        }
    }

    /** Hands each answer to the call waiting on it, until stdin closes: the turn was ended. */
    func listen() {
        while let line = readLine() {
            guard let answer = parsed(line), let id = answer["id"] as? String else { continue }
            let call = lock.withLock { waiting.removeValue(forKey: id) }
            call?.resume(returning: answer["text"] as? String ?? "")
        }
        exit(0)
    }
}

func parsed(_ line: String) -> Fields? {
    (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? Fields
}

/** A JSON Schema as the model is held to one. What it cannot say of a value is left to the handler's own check. */
func schema(_ given: Fields, _ name: String, _ root: Fields) -> DynamicGenerationSchema {
    if let path = given["$ref"] as? String, let key = path.split(separator: "/").last {
        let defined = (root["$defs"] ?? root["definitions"]) as? Fields
        // Named by its path, so a definition that holds itself ends.
        if let found = defined?[String(key)] as? Fields, name.count < 200 { return schema(found, name + "_" + key, root) }
        return DynamicGenerationSchema(type: String.self)
    }
    if let choices = given["enum"] as? [Any] {
        let words = choices.compactMap { $0 as? String }
        if !words.isEmpty { return DynamicGenerationSchema(name: name, anyOf: words) }
    }
    if let word = given["const"] as? String { return DynamicGenerationSchema(name: name, anyOf: [word]) }
    if let forms = (given["anyOf"] ?? given["oneOf"]) as? [Fields] {
        let present = forms.filter { $0["type"] as? String != "null" }
        if present.count == 1 { return schema(present[0], name, root) }
        if !present.isEmpty {
            return DynamicGenerationSchema(name: name, anyOf: present.enumerated().map { schema($1, "\(name)_\($0)", root) })
        }
    }
    let type = given["type"] as? String ?? (given["type"] as? [String])?.first { $0 != "null" }
    switch type {
    case "integer": return DynamicGenerationSchema(type: Int.self)
    case "number": return DynamicGenerationSchema(type: Double.self)
    case "boolean": return DynamicGenerationSchema(type: Bool.self)
    case "array":
        return DynamicGenerationSchema(
            arrayOf: schema(given["items"] as? Fields ?? [:], name + "_item", root),
            minimumElements: given["minItems"] as? Int,
            maximumElements: given["maxItems"] as? Int)
    case "object":
        let fields = given["properties"] as? Fields ?? [:]
        let required = Set(given["required"] as? [String] ?? [])
        return DynamicGenerationSchema(name: name, description: given["description"] as? String, properties: fields.keys.sorted().map { key in
            let field = fields[key] as? Fields ?? [:]
            return DynamicGenerationSchema.Property(
                name: key, description: field["description"] as? String,
                schema: schema(field, name + "_" + key, root), isOptional: !required.contains(key))
        })
    default: return DynamicGenerationSchema(type: String.self)
    }
}

struct SiteTool: Tool {
    let name: String
    let description: String
    let parameters: GenerationSchema
    let wire: Wire

    func call(arguments: GeneratedContent) async throws -> String {
        await wire.call(name, parsed(arguments.jsonString) ?? [:])
    }
}

func text(_ words: String) -> [Transcript.Segment] { [.text(Transcript.TextSegment(content: words))] }

/** The turns before the one asked, as the session would have kept them. */
func entries(_ history: [Fields], _ instructions: String, _ tools: [SiteTool]) throws -> [Transcript.Entry] {
    var entries: [Transcript.Entry] = [.instructions(Transcript.Instructions(
        segments: instructions.isEmpty ? [] : text(instructions),
        toolDefinitions: tools.map { Transcript.ToolDefinition(tool: $0) }))]
    for turn in history {
        let words = turn["text"] as? String ?? ""
        let id = turn["id"] as? String ?? ""
        let name = turn["name"] as? String ?? ""
        switch turn["type"] as? String {
        case "prompt": entries.append(.prompt(Transcript.Prompt(segments: text(words))))
        case "response": entries.append(.response(Transcript.Response(assetIDs: [], segments: text(words))))
        case "call":
            entries.append(.toolCalls(Transcript.ToolCalls([
                Transcript.ToolCall(id: id, toolName: name, arguments: try GeneratedContent(json: turn["input"] as? String ?? "{}"))])))
        case "result": entries.append(.toolOutput(Transcript.ToolOutput(id: id, toolName: name, segments: text(words))))
        default: continue
        }
    }
    return entries
}

func answer(_ turn: Fields, _ wire: Wire) async throws {
    let model = SystemLanguageModel.default
    if case .unavailable(let reason) = model.availability {
        switch reason {
        case .appleIntelligenceNotEnabled: throw Failure(kind: "unavailable", message: "Apple Intelligence is turned off. Turn it on in System Settings.")
        case .modelNotReady: throw Failure(kind: "unavailable", message: "Apple Intelligence is still getting its model ready. Try again later.")
        default: throw Failure(kind: "unavailable", message: "This Mac does not run Apple Intelligence.")
        }
    }
    let tools = try (turn["tools"] as? [Fields] ?? []).map { tool in
        let input = tool["inputSchema"] as? Fields ?? [:]
        let name = tool["name"] as? String ?? ""
        return SiteTool(
            name: name, description: tool["description"] as? String ?? "",
            parameters: try GenerationSchema(root: schema(input.isEmpty ? ["type": "object"] : input, name, input), dependencies: []),
            wire: wire)
    }
    let kept = try entries(turn["history"] as? [Fields] ?? [], turn["instructions"] as? String ?? "", tools)
    let prompt = turn["prompt"] as? String ?? ""
    let setUp = try await model.tokenCount(for: Array(kept.prefix(1)))
    let asked = try await model.tokenCount(for: kept) + model.tokenCount(for: prompt)
    if asked >= model.contextSize {
        throw Failure(kind: "full", message: setUp >= model.contextSize / 2
            ? "The instructions and tools take \(setUp) of the \(model.contextSize) tokens this Mac's model holds. Give it fewer tools, or shorter ones."
            : "This conversation is longer than this Mac's model can hold. Start a new one.")
    }
    let session = LanguageModelSession(model: model, tools: tools, transcript: Transcript(entries: kept))
    var said = ""
    for try await part in session.streamResponse(to: prompt) {
        // A snapshot holds the answer so far, or starts again after a call.
        let fresh = part.content.hasPrefix(said) ? String(part.content.dropFirst(said.count)) : part.content
        said = part.content
        if !fresh.isEmpty { wire.say(["type": "text", "text": fresh]) }
    }
    let output = try await model.tokenCount(for: said)
    let whole = try await model.tokenCount(for: Array(session.transcript))
    wire.say(["type": "end", "input": max(0, whole - output), "output": output])
}

func failure(_ thrown: any Error) -> Failure {
    if let failure = thrown as? Failure { return failure }
    if let failed = thrown as? LanguageModelSession.ToolCallError { return failure(failed.underlyingError) }
    switch thrown as? LanguageModelError {
    case .contextSizeExceeded: return Failure(kind: "full", message: "What the tools answered is longer than this Mac's model can hold. Ask for less at once, or start a new conversation.")
    case .guardrailViolation, .refusal: return Failure(kind: "blocked", message: "Apple's safety filter stopped this answer. Try asking in other words.")
    default: return Failure(kind: "failed", message: String(describing: thrown))
    }
}

@main struct OnDevice {
    static func main() async {
        let wire = Wire()
        guard let line = readLine(), let turn = parsed(line) else { return }
        Thread.detachNewThread { wire.listen() }
        do { try await answer(turn, wire) } catch {
            let failed = failure(error)
            wire.say(["type": "fail", "kind": failed.kind, "message": failed.message])
        }
    }
}
`
