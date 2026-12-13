# AmLang v0.18.0 Release Notes

**Release Date:** Unreleased

v0.18.0 adds default interface methods, compile-time tests on generic type parameters, and struct literals whose type comes from a generic argument. It fixes wrong results in safe calls, suspend functions and generic code, and reports several formerly accepted constructs as source errors. Upgrade to **am-lang-core 0.18.0** with the compiler. Compiler V2 2.2.0 is prepared alongside this release.

## Upgrade attention

### Custom equality and step operators (#1103, #1121, #1127, #1128)

Declarations of `op ==`, `op !=`, `op ++` and `op --` are compile errors. V0.17.0 already rejected `op !=` as an unknown operator. It accepted the other declarations, but declaration acceptance did not guarantee dispatch to the custom operator. For object equality, replace the declarations with `equals(other: Object)` and `hash()`. Equal objects must return the same hash. The compiler derives inequality from equality.

| Before | After |
|---|---|
| Declare `op ==` or `op !=` on a class | Override `equals(other: Object): Bool` and `hash()` together |
| Declare `op ++` or `op --` on a counter and write `counter++` or `--counter` | Use a named update such as `counter.advance()` or `counter.retreat()` |
| `flag++` on a `Bool` or `color++` on an enum | Write `flag = !flag` for a toggle. Choose the next enum member explicitly. |

V0.17.0 already rejected an enum step and allowed stepping a Bool. Signed and unsigned integer types, `Float`, `Double` and their nullable forms still support prefix and postfix stepping.

A comparison such as `item == null` now bypasses a custom `equals` method. If an override used to treat a missing value as equivalent to a sentinel object, express that policy explicitly, for example `item == null || item.isEmpty()`. (#1119)

### Generic defaults follow the concrete type (#957)

**Breaking.** A generic default preserves a primitive, enum or struct value type, or the variant's existing nullable type. A reference default is null and has a nullable type, including for a concrete reference type such as `String`. For a generic method that should expose a possibly null default, change its return type:

```amlang
// Before
fun empty(): T { return default(T) }

// After
fun empty(): T? { return default(T) }
```

The original `fun empty(): T` still returns `0` for `T = Int`, with type `Int`. A reference specialization such as `T = String` needs a nullable return or a fallback such as `default(String) ?? ""`. An unguarded member call on a reference default, including through an inferred local, can now report a nullable receiver. Handle absence with `default(T)?.toString()` in a reference specialization, supply a fallback with `??`, or use `!!` when a present value is required. (#861, superseded by #957)

### Type-parameter names and guards (#990, #992, #1006, #1009, #1124, #1205)

| Before | After |
|---|---|
| `fun put(T: Int)` or `var T = 0` inside `Box<T>` | Rename the parameter or local, for example `fun put(value: Int)` or `var count = 0`. The same applies to constructor, lambda, loop and catch variables. Fields such as `this.T` remain value operands. |
| From interim builds: a function-body `#if T is Object` block | Use `if (T is Object) { ... }`. Keep `#if` around declarations in class bodies. |
| From interim builds: a class-body `#if T is Any` intended to select only the boxed `Any` variants | Write `#if T is exact Any`. Plain `T is Any` is true for every type argument. |
| A type-test target written `T is String?` | Use `T is String && T is nullable` when both conditions matter. |
| A static method in `Box<T>` uses the enclosing class's `T` in `o is T` or `check<T>(o)` | Give the static method its own type parameter, such as `U`, and use `o is U` or `check<U>(o)`. |

V0.17.0 did not support either form of type-parameter `#if`.

A branch made unreachable by a compile-time type test is skipped for that variant. For example, a type error inside `if (T is Int) { ... }` is reported for the `Int` variant and skipped for a `String` variant. Exercise the variants you intend to support.

### Interface redeclarations and abstract classes (#1142)

Change `interface Child : Parent { fun name(): String }` to `interface Child : Parent { override fun name(): String }` if `Parent` already declares that signature. The same rule applies when the redeclaration supplies a body. Preserve the inherited return type and remove `override` from methods with no matching inherited declaration.

The v0.17.0 compiler already rejected the sampled redeclaration and incomplete base. The new rules clarify how to declare the override and leave implementation to a descendant. A class must fulfill the whole interface hierarchy. Change an incomplete base such as `open class Base : Named { }` to `open class Base : Named { abstract fun name(): String }` if a descendant supplies the method. Instantiate the implemented descendant where you previously wrote `new Base()`.

### Enum identity in runtime tests (#1036)

Given `a: Any` holding a `Color`, `a is Int` used to match an Int-backed enum. Use `a is Color` to recognize the enum and `a as Int` where you need its backing value. In a `when` with both branches, the enum now reaches `is Color`.

### Safe-call callbacks and checked returns (#1061, #989, #970)

An already-typed `() => String?` callback passed to a `() => String` parameter reports a source error. An inline lambda such as `() => item?.name()` can still compile in that call position because its result is converted to the expected type. If the receiver is null, v1 and V2 now raise `NullAssignmentError` inside the lambda. The v0.17.0 v1 probe passed null to the caller. Use `() => item?.name() ?? ""` for a non-null result, or change the parameter to `() => String?` when absence is meaningful.

Null guards now cover additional cast shapes, including grouped or erased operands in shared generic closures. A non-null cast such as `value as Widget` already rejected a null `Any` in v0.17.0. Use `value as Widget?` where null is a valid result. (#1089, #1064, #1096)

`NullAssignmentError` at a non-null return now covers additional generic and conditional result shapes. Initialize the value before returning it, or declare a nullable result if the caller should handle absence. Direct nullable String returns and the sampled unset String array read already raised this error in v0.17.0.

Generic class overloads that can coincide after substitution are rejected. V0.17.0 already rejected the example below. The checks in this release also cover conflicts found while specializing callbacks and generic classes. For example, `pick(x: T)` and `pick(x: String)` overlap for `T = String`. Give the operations distinct names, such as `pickValue` and `pickText`. (#1107)

### Coalescing a value that is always present (#831)

`0 ?? 42` now returns `0`, and `false ?? true` returns `false`. The compiler warns “Left side of ?? is never null; the fallback is unused” and skips the fallback, including any side effects. If zero or false should select a fallback, use an explicit condition such as `if (count == 0) fallback() else count` or `if (flag) flag else fallbackFlag()`. Use `??` for a nullable value.

### Amiga-family file paths

**Breaking on AmigaOS, MorphOS and AROS.** `new File("/Work/project")` now addresses `Work:project`. A lone leading slash selects a volume or assign. Replace `new File("/sibling")` with `new File("../sibling")` if you meant a path relative to the parent directory. An explicit AmigaDOS `//sibling` is preserved and steps up **two** directories, equivalent to `../../sibling`. The native path helper also applies the rule to FileStream and to process working directories and program paths. For Amiga-style conversion, `fromUnixPath`, `toUnixPath` and `convertPath` use `/Work/x` for `Work:x`. An explicit current-volume path such as `:x` has no Unix form.

## Default interface methods (#1142)

An interface can supply a body that implementing classes inherit:

```amlang
interface Named {
    fun name(): String
    fun greeting(): String { return "Hello, " + this.name() }
}

class Guest : Named {
    override fun name(): String { return "guest" }
}
```

`new Guest().greeting()` returns `"Hello, guest"`, including when called through a `Named` reference. A class method takes precedence over the default, including one inherited from a superclass. A sub-interface can override the default. If unrelated interfaces supply conflicting defaults, implement the method in the class.

## Compile-time type tests (#990, #992, #1006, #1009)

Use an ordinary condition in a generic function body:

```amlang
class TypeProbe<T> {
    fun isNullableInt(): Bool {
        if (T is exact Int && T is nullable) {
            return true
        }
        return false
    }
}
```

`T is X` follows the matching rules of value-level `is`. `T is exact X` requires the same type, ignoring the nullable suffix. `T is nullable` checks the suffix separately, so the example is true for `Int?` and false for `Int`. Plain `Any` has no nullable suffix even though it can hold null.

Use `#if` in a generic class body to select declarations and layout:

```amlang
class TypeProbeWithField<T> {
    #if T is Object
    private var items: T?[] = new T?[1]
    #else
    private var items: T[] = new T[1]
    #endif
}
```

Ordinary value tests fold when the static type determines the answer. For example, `s is Object` folds to true for a non-null `String`, while a `String?` still needs a null check. A folded `read() is X` still evaluates `read()` once. A test inside a safe chain retains its runtime guard.

## Struct literals in generic code (#1040)

A literal can take its type from the specialized parameter, including when another argument establishes that type:

```amlang
struct Point { var x: Int }

// Inside a class
static fun fallback<T>(value: T, example: T): T { return value }

// Inside a method
var example: Point = { x: 1 }
var point = fallback({ x: 5 }, example)
var explicit = fallback<Point>({ x: 6 }, example)
```

The same contextual typing works for a specialized generic return or assignment. Supply an explicit type argument or another typed argument when the literal alone leaves the type unknown.

## File paths and collections

Use `File.toNativePath("/Work/project")` when handing a path to a native API or external program. It yields `Work:project` on the Amiga-family targets, converts slash separators on Windows, and leaves the path unchanged on Unix. Core applies the Amiga-family conversion internally through its native path adapter. Use the explicit helper for paths you hand to an external interface, including when you need Windows separator conversion.

`HashMap` with a nullable key type and `HashSet` with a nullable element type now accept null. For example, a `HashMap<String?, Int>` can store a value under the null key and find it again after growing. Removed references are released from their backing slots. (#992, #1126)

## Generated C and deep calls

V1 shares generic bodies that create layout-compatible closures. For example, two reference variants of a generic class whose method returns a lambda capturing `this` can share the C body when capture layout and call ABI agree. Each variant still constructs its own closure class. This reduces duplicated generated C. (#1125)

The CLI uses a larger compilation worker stack for deeply nested call expressions. A regression test compiles a 900-call chain with a 1 MiB launcher stack. The worker uses at least 32 MiB where the JVM stack size can be determined and honors larger launcher settings. (#1163)

### Calls and tests that can resolve differently

- An enum-specific extension takes precedence over an extension on its backing type. A primitive receiver cannot use an enum extension. For example, `color.describe()` selects the enum overload when both overloads exist. (#949)
- Arithmetic operators select an overload from the right operand's result type and use the selected return type. For example, `left + makeValue()` uses the type returned by `makeValue()`. Open methods called from shared generic bodies dispatch to the runtime override. (#959, #1123)
- A fallback such as `item ?? fallbackField` binds the field in the enclosing scope. Generic extension calls use their explicit type arguments. A test such as `value is Probe.T` uses the qualified type even when a type parameter is also named `T`. (#851, #860, #1232)

## Fixes

- **Null handling and ownership.** Safe navigation and `??` preserve the result's nullability, evaluate fallbacks lazily and retain values for their callers. Grouped assertions and casts check the right operand. Casts of boxed values and interface conversions retain the value's runtime identity.
- **Struct stores and suspension.** Compound updates, grouped receivers and stores into struct members preserve the selected destination across suspension. Guarded blocks resume only at emitted labels.
- **Generic calls and closures.** Shared bodies use the proper specialized callee or virtual method. Static generic forwarding emits the callee even when no more class variants are pending. Callback inference, overload selection and explicit extension arguments use the owning variant.
- **Diagnostics and build output.** Wrong generic arity, invalid static type-parameter use, and bad casts report at the source. C generation handles comparison operators following casts, array literal chains, and nested executable output paths.

- **Core on AmigaOS and large collections.** `File.listFiles` uses ExNext so it finds entries under MorphOS's 68k emulation. Concurrent AmigaOS `Process.captureStdoutInDir` calls use separate command buffers. #1032 tracks the other capture calls. List growth avoids the overflow that occurred at about 14.3 million elements. (#1168)

## Compiler V2 2.2.0

V2 implements default interface methods and compile-time type-parameter tests, contextual struct literals, and the operator and generic-default rules above. It fixes specialization of callbacks and nullable generic fields, guarded struct stores, grouped compound updates, and cast results inside templates. Explicit function-type arguments to calls are supported. Use core 0.18.0 for the interface conversion and dispatch helpers used by generated C.

For V2 migrations, check code that depends on side effects during evaluation. Eager operands and positional arguments now evaluate left to right. For example, `consume(obj.count, obj.reset())` reads the count before the reset. Steps on const properties, including through a temporary receiver, now report a source error. Update a mutable local instead. A static signature must declare its own type parameter where it previously used the enclosing class's parameter. Keep a captured callback in its function type instead of passing it to a nominal `Runnable` or `FunctionReference` parameter. A struct declaration that implements an interface now fails validation where it previously could reach code generation. Use a class when interface dispatch is required. See the [V2 changelog](https://github.com/anderskjeldsen/am-lang-compiler-code-v2/blob/v2.2.0/CHANGELOG.md) for additional validation changes. (#1146, #1190, #1226, #1152, #1111, #1173)

## Upgrading to v0.18.0

1. Install compiler v0.18.0, or use compiler V2 2.2.0 where applicable.
2. Update your project to use am-lang-core 0.18.0.
3. Apply the changes in [Upgrade attention](#upgrade-attention). When upgrading from before v0.17.0, also follow the [v0.17.0 upgrade steps](RELEASE_NOTES_v0.17.0.md#upgrading-to-v0170).
4. Rebuild all objects for the target and run your tests, including generic variants, null paths, and suspend paths your project uses.

## Known limitations

- V2 reports a compile error for runtime `is` tests against function signatures because their signature information is erased. Explicit function-type arguments in calls are supported. (#1238)
- A chain of 100,000 calls still crashes V2. Split extremely long generated expressions into shorter statements. (#1245)

See the [v0.18.0 changelog](CHANGELOG_v0.18.0.md) for the complete list of changes.
