# Writing Edict Programs

You are writing programs in Edict. Edict programs are JSON ASTs — not text source code. You produce a JSON object and a compiler validates, type-checks, and compiles it.

## Program Structure

Every program is a module:

```json
{
  "kind": "module",
  "id": "mod-main-001",
  "name": "main",
  "imports": [],
  "definitions": [ /* functions, records, enums */ ]
}
```

## Critical Rules

- **Every node** needs a unique `id` (string) and a `kind` (string)
- **Function params** need `kind: "param"` with `name`, `type`, and `id`
- **Identifiers** are objects: `{ "kind": "ident", "id": "id-x-001", "name": "x" }`
- **`call.fn`** is an expression (ident object), NOT a bare string
- **`if.then`** and **`if.else`** are arrays of expressions (not single expressions)
- **Effects**: `"pure"`, `"io"`, `"reads"`, `"writes"`, `"fails"` — functions that call `print` need `"io"`
- **Types**: `{ "kind": "basic", "name": "Int" }` — available names: `Int`, `Float`, `String`, `Bool`

## Complete Working Example: Hello World

```json
{
  "kind": "module",
  "id": "mod-hello-001",
  "name": "hello",
  "imports": [],
  "definitions": [
    {
      "kind": "fn",
      "id": "fn-main-001",
      "name": "main",
      "params": [],
      "returnType": { "kind": "basic", "name": "Int" },
      "effects": ["io"],
      "contracts": [],
      "body": [
        {
          "kind": "call",
          "id": "call-print-001",
          "fn": { "kind": "ident", "id": "ident-print-001", "name": "print" },
          "args": [
            { "kind": "literal", "id": "lit-hello-001", "value": "Hello, World!" }
          ]
        },
        { "kind": "literal", "id": "lit-zero-001", "value": 0 }
      ]
    }
  ]
}
```

Key observations from this example:
- `main` returns Int (the last expression in body is the return value)
- `print` is called via a `call` node where `fn` is an `ident` expression
- Effects `["io"]` is required because `print` has side effects
- `contracts` is an empty array (no contracts needed for hello world)

## Function Definition Template

```json
{
  "kind": "fn",
  "id": "fn-NAME-001",
  "name": "NAME",
  "params": [
    { "kind": "param", "id": "param-x-001", "name": "x", "type": { "kind": "basic", "name": "Int" } }
  ],
  "returnType": { "kind": "basic", "name": "Int" },
  "effects": ["pure"],
  "contracts": [],
  "body": [ /* expressions */ ]
}
```

## Common Expression Nodes

- **Literal**: `{ "kind": "literal", "id": "lit-001", "value": 42 }` (Int, Float, String, Bool)
- **Ident**: `{ "kind": "ident", "id": "id-001", "name": "x" }`
- **Call**: `{ "kind": "call", "id": "call-001", "fn": <ident>, "args": [<expr>, ...] }`
- **Binop**: `{ "kind": "binop", "id": "bin-001", "op": "+", "left": <expr>, "right": <expr> }`
- **If**: `{ "kind": "if", "id": "if-001", "condition": <expr>, "then": [<expr>], "else": [<expr>] }`
- **Let**: `{ "kind": "let", "id": "let-001", "name": "x", "type": <type>, "value": <expr> }`
- **Comparison ops**: `"=="`, `"!="`, `"<"`, `">"`, `"<="`, `">="` — return Bool
- **Arithmetic ops**: `"+"`, `"-"`, `"*"`, `"/"`, `"%"`
- **Boolean ops**: `"and"`, `"or"`, `"not"` (not is a unop)

## When You Get Errors

The compiler returns structured JSON errors. Each error has:
- `error`: the error type (e.g., `"type_mismatch"`, `"undefined_reference"`)
- `nodeId`: which AST node caused it — fix THIS specific node
- `expected` / `actual`: what was expected vs what you produced
- `candidates`: for typos, similar valid names ranked by edit distance

Fix the specific node referenced by `nodeId` and resubmit the entire corrected AST.
