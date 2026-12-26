// Bridge to the language model that ships with macOS (Apple's FoundationModels framework).
// Reads one JSON request per line on stdin and answers with one JSON line on stdout.
// Nothing leaves this Mac.
//
//   {"op":"choose","id":1,"system":"...","turns":[{"user":"...","tool":"search_flights"}],"text":"...","tools":["a","b"],"temperature":0.7}
//   {"op":"explain","id":2,"system":"...","text":"...","temperature":0.3}
//
// Every choice starts from the written conversation. Keeping a session open between steps would be
// tempting, but the model then sees slightly different text from a rebuilt one and chooses differently,
// and a replay would no longer be the same agent as the recording.
import Foundation
import FoundationModels

struct Turn: Decodable, Sendable { let user: String; let tool: String }
struct Ask: Decodable, Sendable {
  let op: String
  let id: Int
  var system: String?
  var turns: [Turn]?
  var text: String?
  var tools: [String]?
  var temperature: Double?
}

let out = NSLock()
@Sendable func reply(_ fields: [String: Any]) {
  guard let d = try? JSONSerialization.data(withJSONObject: fields), let s = String(data: d, encoding: .utf8) else { return }
  out.withLock { print(s); fflush(stdout) }
}

@Sendable func text(_ s: String) -> Transcript.Segment { .text(.init(content: s)) }

/// The conversation so far. An answer in it is just the name of the tool.
@Sendable func conversation(_ system: String, _ turns: [Turn]) -> LanguageModelSession {
  var entries: [Transcript.Entry] = [.instructions(.init(segments: [text(system)], toolDefinitions: []))]
  for t in turns {
    entries.append(.prompt(.init(segments: [text(t.user)])))
    entries.append(.response(.init(segments: [text(t.tool)])))
  }
  return LanguageModelSession(model: SystemLanguageModel.default, transcript: Transcript(entries: entries))
}

/// The answer must be exactly one of the tools on offer.
@Sendable func oneOf(_ tools: [String]) throws -> GenerationSchema {
  try GenerationSchema(root: DynamicGenerationSchema(name: "Tool", anyOf: tools), dependencies: [])
}

@Sendable func usage(_ u: LanguageModelSession.Usage, _ start: Date) -> [String: Any] {
  ["input": u.input.totalTokenCount, "cached": u.input.cachedTokenCount, "output": u.output.totalTokenCount,
   "ms": Int(Date().timeIntervalSince(start) * 1000)]
}

@Sendable func choose(_ a: Ask) async {
  let start = Date()
  do {
    let r = try await conversation(a.system!, a.turns!).respond(
      to: a.text!, schema: try oneOf(a.tools!), includeSchemaInPrompt: false,
      options: GenerationOptions(temperature: a.temperature, maximumResponseTokens: 40))
    var fields = usage(r.usage, start)
    fields["id"] = a.id
    fields["tool"] = try r.content.value(String.self)
    reply(fields)
  } catch { reply(["id": a.id, "error": String(String(describing: error).prefix(300))]) }
}

@Sendable func explain(_ a: Ask) async {
  let start = Date()
  do {
    let r = try await LanguageModelSession(instructions: a.system).respond(
      to: a.text!, options: GenerationOptions(temperature: a.temperature, maximumResponseTokens: 60))
    var fields = usage(r.usage, start)
    fields["id"] = a.id
    fields["text"] = r.content
    reply(fields)
  } catch { reply(["id": a.id, "error": String(String(describing: error).prefix(300))]) }
}

guard case .available = SystemLanguageModel.default.availability else {
  reply(["fatal": "The on-device model is not available: \(SystemLanguageModel.default.availability)"])
  exit(2)
}
reply(["ready": true, "contextSize": SystemLanguageModel.default.contextSize])

await withTaskGroup(of: Void.self) { group in
  while let line = readLine() {
    guard let a = try? JSONDecoder().decode(Ask.self, from: Data(line.utf8)) else { reply(["error": "Could not read a request"]); continue }
    switch a.op {
    case "choose": group.addTask { await choose(a) }
    case "explain": group.addTask { await explain(a) }
    default: reply(["id": a.id, "error": "Unknown op \(a.op)"])
    }
  }
}
