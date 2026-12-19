# AmLang v0.19.0 Release Notes

Unreleased

**Breaking (#1174). Comparing different primitive types now requires an explicit `as` conversion.** This release also adds source-level debugging in V1 and V2, improves extension overload resolution, and fixes generic code generation. Use am-lang-core 0.19.0 with compiler v0.19.0 or V2 2.3.0.

## Upgrade attention

### Breaking (#1174) — Mixed primitive comparisons require `as`

The operators `==`, `!=`, `<`, `>`, `<=`, and `>=` require the same primitive base type on both sides. The downstream migration covered about 160 comparison sites. Prefer a conversion that preserves the range and meaning of the value.

```amlang
var three: Int = 3
var ln: Long? = 3L
var bound: Long = 10L

// Before: three == ln
var same = (three as Long) == ln

// Before: three < bound
var below = (three as Long) < bound

// The literal adapts to Long. Equality still handles a null ln.
var matchesThree = ln == 3
```

Casting the non-null operand preserves null-aware equality. Casting `ln as Int` throws `NullCastError` if `ln` is null. The same rule applies when concrete types come from instantiated generic members, such as `value` on a `Box<Int>` and a `Box<Long>`.

Numeric literals adapt when they fit. Integer comparisons require a whole value within range. Hex is checked by numeric magnitude: `0xFF` is 255, which fits a `UByte` and exceeds the range of a `Byte`. Replace `b == 0xFF` with `b == -1` to test a signed byte for −1.

Floating-point literals take the other operand's precision, including literals with an `F` suffix. This can change equality results. With `var f = 3.3F` and `var d = 3.3`, both `f == 3.3` and `d == 3.3F` are true. Comparing the two variables as `f == d` requires a cast.

### Extension overloads and feature directives

Review calls with both broad and narrow extension receivers. Overload resolution checks arity and argument types. In V2, when both `tag(Object, Int)` and `tag(String, Int)` apply, `"a".tag(0)` now picks the String receiver. Pass extension arguments explicitly in V2 when the declaration supplies a default. (#1073, #1290–#1292)

V1 reports an error for two feature directives on one member or a class-body directive with no function to gate. Replace stacked directives with a single intended requirement. (#688, #1296)

## Debug AmLang source with `-debug`

Pass `-debug` to `build`, `run`, or `test` on a GCC-compatible target. The compiler emits `#line` directives in generated C and compiles with `-g -O0`, so DWARF records AmLang source locations. Switching modes rebuilds the objects.

```bash
amlc build . -bt linux-x64 -debug
gdb builds/linux-x64/bin/app
```

In GDB, use a breakpoint such as `break Program.aml:11`. With the AmLang extension for VS Code on Linux or macOS, open the package folder, set a breakpoint in an `.aml` file, and press F5 to build and launch. The debugger helpers preview values such as Strings, collections and nullable primitives.

## Fixes

- **Grouped calls and stores (s20).** V1 calls grouped function values such as `(f)(21)` and infers inline lambda signatures inside templates. Grouped compound stores evaluate the receiver once. V2 preserves the inner storage location and tests the runtime implementation behind an interface value. (#1277–#1280, #1288)
- **Generic specialization (s21).** V2 infers receiver and argument types in generic extensions, initializes generic fields in the declaring variant, and preserves specialized operator results and inherited callback signatures. Indexed writes through null boxed structs raise the same assertion as direct field writes. (#1281–#1287)
- **Extension receivers and native platforms (s22).** Applicable extensions are selected using the call arguments. A plain struct can reach a nullable struct extension, and a nullable receiver passes through with its null state unless the call uses an explicit assertion. V1 resolves inherited native implementations consistently and preserves existing generated C scaffolds. (#718, #1289–#1294)
- **V1 diagnostics and generated C.** Non-literal defaults and unresolvable generic arguments produce compile diagnostics. Test and lint print parse errors without a Java stack trace. Headers declare each variant initializer once, and changing Docker images invalidates cached objects. (#937, #1011, #1037, #1043, #1295)
- **Core.** Checked casts distinguish generic interface variants. For example, an object implementing `Gen<Int>` fails a checked cast to `Gen<String>`. Core's mixed primitive comparisons use explicit conversions. (#1099, #1174)

## Compiler V2 2.3.0

V2 applies the same primitive comparison rule, including comparisons involving captures, computed `when` subjects and instantiated generic members. Its debug builds carry AmLang locations through to the generated binary. Additional fixes preserve nullable extension results, specialize struct-valued extension returns and diagnose missing methods on generic or captured interface receivers. V2 also has an AROS x86-64 ABIv11 build target and supports a native make job limit such as `"makeJobs": "1"` in the tool's `config.json`. See the [V2 changelog](https://github.com/anderskjeldsen/am-lang-compiler-code-v2/blob/compiler-next/CHANGELOG.md).

## Upgrading to v0.19.0

1. When published, install compiler v0.19.0 or V2 2.3.0.
2. Update your project to use am-lang-core 0.19.0.
3. Apply the changes in [Upgrade attention](#upgrade-attention). For an older installation, first follow the [v0.18.0 upgrade steps](RELEASE_NOTES_v0.18.0.md#upgrading-to-v0180).
4. Rebuild and run your tests. Include comparisons near numeric bounds, floating-point literal comparisons, and code that calls overloaded extensions.

## Known limitations

- Source debugging requires a GCC-compatible driver. Stepping follows the generated line mappings, and watch expressions use the native debugger's C syntax.
- The VS Code extension runs the full V2 test suite in a debug session. Test class and method selection are available with V1.

See the [v0.19.0 changelog](CHANGELOG_v0.19.0.md) for the detailed V1 changes.
