# AmLang v0.19.0 Release Notes

Released 2026-12-27

**Breaking (#1174). Comparing different primitive types now requires an explicit `as` conversion.** Same-width arithmetic needs matching signedness, and a program with several possible entry points must name one. This release also adds source-level debugging in V1 and V2, `<<=` and `>>=`, defined results for out-of-range shifts, an orderly exit when `main` returns while threads are running, and many diagnostics that used to be a gcc error or a crash. Use am-lang-core 0.19.0 with compiler v0.19.0. Compiler V2 2.3.0, with the same language rules, is released separately and follows shortly.

## Upgrade attention

### Breaking (#602) — Same-width arithmetic requires matching signedness

Convert one operand with `as` before combining same-width signed and unsigned
integers. For example, use `(n as UInt) + count` when `n: Int` is known to be
non-negative and the result should be `UInt`. Numeric literals adapt when they
fit the other operand. Different widths still produce the wider type. This also applies to `+=`, `-=`, `*=`, `/=`, `%=`, `&=`,
`|=` and `^=`. Shift counts for `<<`, `>>`, `<<=` and `>>=` may have
either signedness.

### Breaking (#1174) — Mixed primitive comparisons require `as`

The operators `==`, `!=`, `<`, `>`, `<=`, and `>=` require the same primitive base type on both sides. Expect to edit existing code: across the AmLang packages and their examples about 400 lines need a conversion, most of them loops such as `while (i < list.length())` with `i: Int`, because `length()` is a `UInt`. Write `while ((i as UInt) < list.length())` or declare `var i = 0UI`. Prefer a conversion that preserves the range and meaning of the value.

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

**Breaking (#1329).** When several extension overloads fit only through a conversion and none matches exactly, the call is an error. Select one with `as` on the receiver or the argument, for example `(b as Int).tag()` when both `tag` on `Int` and `tag` on `Long` accept a `Byte`.

V1 reports an error for two feature directives on one member or a class-body directive with no function to gate. Replace stacked directives with a single intended requirement. (#688, #1296)

### Breaking (#1439, #519) — Name the entry point when several qualify

A program with more than one static `main` (its own or a dependency's) no longer picks one silently. Name it on the build target:

```yaml
buildTargets:
  - id: linux-x64
    platform: linux-x64
    main: App.Main.main
```

Only static methods qualify. An instance-only `main` is reported at its declaration; it used to fail in gcc. (#1420)

### Shifts by the type's width or more (#1454)

A shift by a negative count, or by a count at or above the width of the left operand, now has a defined result on every CPU: `0`, or the sign fill for `>>` on a negative signed value. Before, the result was whatever the CPU did (`1 << 32` on an `Int` gave 1 on x86). A constant count that is out of range is also a compile warning. Code that relied on the count wrapping must mask it: `x << (n & 31)`.

### Source that is now rejected

Each of these compiled before and was wrong, crashed the compiler, or failed in gcc. The compiler now reports it on the source line.

- **Assignments in value positions (#1153).** An assignment is a statement: `if (a = b)`, `x = y = 0` and `(n += 1)` as a value are errors.
- **Unknown escapes in strings and characters (#503, #1457).** `"\q"` and a malformed `\x` or `\u` escape are errors that list the valid escapes. `\0` is supported anywhere in a string literal.
- **An enum where `Object` is expected (#1550).** An enum is not an object. Passing, assigning or returning one as `Object` crashed the compiler or the program; it is now an error. `enumValue as Any`, enums as map keys and in collections, `toString`, `==` and `when` are unchanged.
- **`suspend` functions in structs (#1185)** and **`base` calls in struct methods (#1229).** A struct has no parent class and cannot hold a coroutine.
- **Two properties with the same name in a class and its base (#1462)** are reported at their declarations.
- **A type that needs a disabled feature (#476, #1443)**, such as `Double` with `floatingPoint` off, is reported at the parameter, return type or local that uses it, naming the feature.
- **`;` between statements (#1319).** The rule is unchanged (`;` is not a statement separator), but every position now gives the same message on the `;` itself.

### When `main` returns while threads are running (#1446, #1468, #1469)

`main` returning ends the program with its exit code, as before, but the runtime now first asks the other threads to stop. Each one stops at its next allocation, sleep, receive, join or wait, and unwinds normally. `main` waits a bounded time (500 ms; 3 s on AmigaOS, MorphOS and AROS) and then runs the full cleanup. A thread that does not stop in time, such as one in a tight loop that allocates nothing, is cut off and the cleanup is skipped; on AmigaOS and MorphOS it is removed and a line is written to stderr. A program can no longer hang at exit because a background thread never returns or is blocked on a pipe.

If a thread must finish its work, `join()` it before `main` returns.

### Unimplemented native functions throw (#1423)

A freshly scaffolded native stub used to return an unset result: a call gave 0 or crashed. It now throws `Native function <class>.<fun> is not implemented`. Existing filled-in native files are not touched.

### File reads and writes check their range (#1644)

`FileStream.read` and `write` throw when the offset is negative or the range runs past the end of the buffer. They used to overwrite memory behind the buffer, or copy it into the file. `read`, `write`, `readByte` and `writeByte` on a closed file throw as well.

## Debug AmLang source with `-debug`

Pass `-debug` to `build`, `run`, or `test` on a GCC-compatible target. The compiler emits `#line` directives in generated C and compiles with `-g -O0`, so DWARF records AmLang source locations. Switching modes rebuilds the objects.

```bash
amlc build . -bt linux-x64 -debug
gdb builds/linux-x64/bin/app
```

In GDB, use a breakpoint such as `break Program.aml:11`. With the AmLang extension for VS Code on Linux or macOS, open the package folder, set a breakpoint in an `.aml` file, and press F5 to build and launch. The debugger helpers preview values such as Strings, collections and nullable primitives.

## Shift assignments (#1181, #555)

`<<=` and `>>=` are available on locals, fields, array elements and nullable storage, with a full expression on the right:

```amlang
var flags = 1
flags <<= bit + 1
mask[i] >>= 2
```

## Out-of-memory messages name the source line (#448)

A failed allocation now reports where it happened: `Out of memory allocating Am.Lang.String at App.Loader line 42`. The shutdown that follows is unchanged: the failing thread unwinds, the other threads are stopped and the program exits with a non-zero status. An out of memory in a worker after `main` has started to exit also gives a non-zero status now. (#449)

## Fixes

- **Grouped calls and stores (s20).** V1 calls grouped function values such as `(f)(21)` and infers inline lambda signatures inside templates. Grouped compound stores evaluate the receiver once. V2 preserves the inner storage location and tests the runtime implementation behind an interface value. (#1277–#1280, #1288)
- **Generic specialization (s21).** V2 infers receiver and argument types in generic extensions, initializes generic fields in the declaring variant, and preserves specialized operator results and inherited callback signatures. Indexed writes through null boxed structs raise the same assertion as direct field writes. (#1281–#1287)
- **Extension receivers and native platforms (s22).** Applicable extensions are selected using the call arguments. A plain struct can reach a nullable struct extension, and a nullable receiver passes through with its null state unless the call uses an explicit assertion. V1 resolves inherited native implementations consistently and preserves existing generated C scaffolds. (#718, #1289–#1294)
- **V1 diagnostics and generated C.** Non-literal defaults and unresolvable generic arguments produce compile diagnostics. Test and lint print parse errors without a Java stack trace. Headers declare each variant initializer once, and changing Docker images invalidates cached objects. (#937, #1011, #1037, #1043, #1295)
- **Calls and callbacks.** A bare call inside a lambda finds static methods of the enclosing class and its bases, and a captured callback wins over a static method of the same name. `base.f()` works inside a lambda. An exception thrown by a function value that is called at once, as in `make()()`, is propagated; it used to be swallowed and the call returned 0. Overloads that differ only in a lambda parameter's declared type are told apart. (#854, #1229, #445, #1461)
- **Arrays.** A reference array slot that was never written throws a catchable error when it is read as a non-null value, in templates, array literals and `each` loops, where some forms crashed. A type test on such a slot is false. A `Long` or `ULong` index is bounds-checked in 64 bits; an index of 2^32 or more used to pass the check and read or write outside the array. (#1438, #1463, #1641)
- **Casts and type tests.** A safe call that yields null before a non-null cast throws `NullCastError`. A type test on a null safe-access result is false. Casting an interface value to `Any` keeps the implementation object, so a later `is` or `as` sees the real class. (#1243, #1411, #1100)
- **Generics.** A class that is really named `T` can be used as a type argument. Open generic methods keep base and override in matching virtual slots. A nullable generic extension parameter can specialize to `Any`. (#521, #569, #934)
- **Tests and mocks.** Mocks are restored on every scope exit, including across a suspension and from nested test statements. (#399)
- **Parser.** An array literal can be indexed on the right of a binary operator. Character escapes produce their numeric value. Chained reads of a suspend result outside suspend code are diagnosed. (#936, #1457, #1455)
- **Project scaffolding.** The generated `AI_ASSISTANT_GUIDE.md` matches the current language, and scaffolding never replaces an existing native file. (#642, #1327)
- **Large builds.** A link with thousands of objects lists them in a response file, so it no longer fails with "Argument list too long". The linker must accept `@file` (GCC 4.2 or later, Clang).
- **Suspend functions.** An array store whose right side suspends, such as `this.arr[2] = this.wait()`, wrote through a pointer from a stack frame that had already returned: some forms crashed and some stored a wrong value silently. The element address is now taken again after the resume. A suspension inside a `catch` body no longer loses the statement's temporaries, which crashed a store after the resume. (#1551, #1637)
- **Reflection.** A `#reflect` program links again (20 undefined references from the reflection thunks), and the reflection data is freed in a safe order at exit. (#1635, #1208)
- **Overloads and enums.** An enum argument picks the overload it can convert to, whatever the declaration order, and never an `Object` one. (#1630)
- **Test binaries.** An intermittent crash at exit of test and `-to` builds that use threads (about 1 run in 6 of core's own tests) is fixed. (#1208)
- **Core.** Checked casts distinguish generic interface variants. For example, an object implementing `Gen<Int>` fails a checked cast to `Gen<String>`. Core's mixed primitive comparisons use explicit conversions. An out of memory in a thread's finalizer no longer ends the process in the middle of `main`. On AROS, each thread has its own memory pool. (#1099, #1174, #1484)

## Compiler V2 2.3.0

V2 2.3.0 was released separately, on 2026-12-28. V2 applies the same rules as V1 in this release: the primitive comparison and signedness rules, the entry-point selection, defined shifts, the rejected forms above and the exit behaviour. Its debug builds carry AmLang locations through to the generated binary.

**Upgrade attention for V2**

- **Breaking: a static property is reached through the class that declares it (#1471).** With `class Mid : Base { static var v }` and `class Leaf : Mid`, write `Mid.v`, not `Leaf.v`, as V1 requires. Inherited static methods are unaffected.
- **`#noThrow` is enforced (#445).** V2 now rejects a `#noThrow` function or override whose body can throw, as V1 does, including throws from string templates, implicit conversions and property initializers.
- **Conversions V1 rejects are rejected (#1545).** A primitive or a plain struct where `Object` is expected, and an `Any` where a specific type is expected, are validation errors with V1's message. They used to reach gcc or run by accident. Convert with `as`.
- **Unknown command-line flags are errors (#1539).** A flag V1 accepts that V2 does not implement is accepted with a warning, so existing Makefiles keep working.
- **Flags written as `[a, b]` in `package.yml` are applied (#1548).** V2 silently dropped `gccAdditionalOptions`, `additionalLinkerFlags` and `gccAdditionalLibraries` given as a one-line list. They are now used, as in V1. Check packages that carry such a list for options you did not know were inactive.
- **Malformed `package.yml` lines are errors (#843, #1548).** A line such as `tag:v1` (no space after the colon) used to be ignored, or read as something else. V2 now stops with the file and line number.

- **Integer literals are checked against their type (#1643).** A literal that does not fit, such as `var b: Byte = 300B`, or one with a leading zero, such as `010`, is an error, as in V1. V2 used to wrap it silently.
- **Array literal elements are checked against the declared type (#1630, #1642).** `var a: Int[] = [1, "a"]` is an error with V1's message.
- **Enum values are checked as in V1 (#1660).** A leading zero, a suffix of another type and a value outside the base type are errors. A value written as an expression, such as `1 + 2`, is an error as well; V2 used to take the first number silently. Hex values such as `0xFF` have their right value; they silently became 0.
- **A local declared `T?` is null-checked at every access (#1651).** After `var f: Node? = find(k)`, reading `f.n` or `f!!.n` on null throws; it used to crash. A `#noThrow` function that accesses such a local is now rejected, also inside `if (f != null)`, as in V1.
- **Storing null in a local that can't be null throws at the store (#1663).** A loop that walks a chain until null needs a nullable local: write `var v: View? = view`, not `var v = view`, before `while (v != null) { v = v.parentView }`. `p = maybe?.trim()` also throws when `maybe` is null and `p` can't be null.
- **8 and 16 bit arithmetic wraps before it is stored in a wider type (#1662).** With a `UByte` `ub` of 200 and a `Long` `x`, `x = ub + ub` gives 144; it gave 400.
- **A local without a type gets the type of the whole expression (#1662).** Code V2 accepted because of a wrong type can now be an error, as in V1: `if` branches that differ in type, or arithmetic that mixes `UInt` and `Int`.

**New in V2**

- **`amlc deps` (#1113)** fetches a project's git dependencies, and `-fld` updates them. Every level of a dependency chain is cloned into the root project's `dependencies/` folder, as V1 does; a project fetched by an older V2 keeps working from its existing clones. A dependency folder that holds your own files is never deleted. (#1538)
- **`-pof <file>`** (package override file), **`-cores <n>`** and **`-h`/`--help`** work as in V1. (#1539)
- **`package.yml` reading:** lists over several lines (`features: [` … `]`), a comment after `key:`, quoted keys and the usual escapes in quoted strings are read as V1 reads them. (#1548)
- An **AROS x86-64 ABIv11** build target, and a native make job limit such as `"makeJobs": "1"` in the tool's `config.json`.

**Fixes in V2**

- **Interface values:** `is` on an `Any` that holds an interface value sees the real class; an interface value keeps one representation across `Any`, `Object` and calls; a hot call loop on a generic interface local is up to 2.5 times faster. (#1499, #1100, #1110)
- **`as Any`:** the cast gives a boxed value wherever it is written, and `a as Any == b as Any` compares with `equals`. An equality after any cast, such as `make() as Foo == g`, calls `equals` instead of comparing pointers. A null `Any` cast to a nullable type stays null. (#1544, #1562, #1627)
- **Array stores:** the receiver, the index, the bounds check and the right side are each evaluated once, in that order, as in V1; the bounds check now comes before the right side. A store with a computed index and a suspending right side, such as `arr[i++] = wait()`, no longer crashes or skips the rest of the function. (#1634)
- **Stores into the class's own arrays:** `arr[0] = "x"` without `this.` was silently lost when the array holds objects. It is stored now, and so are `arr[i]++` on nullable numbers. (#1664)
- **`Any` members:** a number, `0` or `false` in an `Any` member, or in a generic class used with `Any`, is kept when it is read or stored without `this.`; it could become null or crash. (#1665)
- **Array literals:** a literal is built with the element type of the place it goes to, wherever it is written: an assignment, an argument, a return, an `if` or `when` branch, or after `??`. Forms such as a `Long[]` or `Int?[]` given a literal of `Int` values held wrong values or crashed. (#1642)
- **Null assertions:** `x!!` throws `NullAssertionError` in comparisons, conversions to `Any`, generic calls and stores such as `(f!!).n = 9`, where some forms passed the null on or crashed. (#1639)
- **Stores:** a store whose right side replaces the object being written to no longer writes into freed memory, and a `Long` index is bounds-checked in 64 bits. (#1638, #1641)
- **Generic classes:** an `Any` field cast to a type parameter keeps null instead of turning it into 0. (#1629)
- **Crashes that are now errors:** casting an `Any` that holds a primitive to an interface or to `Object` throws the cast error; reading or storing through an array slot that was never written throws. (#1564, #1463, #1464)
- Nullable extension results, struct-valued extension returns, and missing methods on generic or captured interface receivers are handled as in V1.

## Upgrading to v0.19.0

1. Install compiler v0.19.0.
2. Update your project to use am-lang-core 0.19.0.
3. Apply the changes in [Upgrade attention](#upgrade-attention). For an older installation, first follow the [v0.18.0 upgrade steps](RELEASE_NOTES_v0.18.0.md#upgrading-to-v0180).
4. If the project or its dependencies have more than one static `main`, add `main:` to each build target.
5. Rebuild and run your tests. Include comparisons near numeric bounds, floating-point literal comparisons, shifts by a computed count, code that calls overloaded extensions, and programs that start threads and return from `main` while they run.

## Known limitations

- Source debugging requires a GCC-compatible driver. Stepping follows the generated line mappings, and watch expressions use the native debugger's C syntax.
- The exit behaviour and the dependency fetch quoting on AmigaOS, MorphOS and AROS were checked by reading the code and on Linux, not yet by a run on each target.
- V2 reads the YAML that a `package.yml` normally uses. Multi-line plain or quoted scalars, block scalars (`|`, `>`), anchors and a byte-order mark are reported as errors.
- In V2, a number literal inside a string template in a property initializer, such as `"${010}"`, is not range-checked. (#1643)
- Indexing a null array, and looping over a null list with `each` in V2, crash instead of throwing. (#1661, #1718)
- In V2, an un-annotated local read from an array member inside a lambda, `() => { var x = la[0]; ... }`, can get too narrow a type, which cuts a `Long`. Declare the type: `var x: Long = la[0]`. (#1698)
- In V2, `q != v` is true when a nullable object `q` and an `Any` member `v` are both null. (#1700)
- In V2, some conversions of narrow numbers to `Long?`, and `for` bounds written with `&`, `|` or `^`, give wrong values. (#1705)
- In V2, some stores of null into a local that can't be null are not checked, and a later use can crash. Examples are a value that comes through a generic call with inferred type arguments, and the result of a user-defined operator. (#1711, #1719)
- On AmigaOS, output printed by several threads at the same time can be garbled, and can crash the machine in debug and test builds. (#1710)
- On Amiga, the am-cc bundled with V2 refuses some C that V2 writes and stops with an error: some struct literals with nullable primitive fields, some struct values chosen by a condition and then modified, and integer division by a literal zero.
- The VS Code extension runs the full V2 test suite in a debug session. Test class and method selection are available with V1.

See the [v0.19.0 changelog](CHANGELOG_v0.19.0.md) for the detailed V1 changes.
