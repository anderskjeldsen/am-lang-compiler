# Type System

Am Lang features a strong static type system that provides type safety while maintaining performance and interoperability with C code.

## Overview

The Am Lang type system includes:
- Primitive types that map directly to C types
- Object types for classes and interfaces
- Nullable types for safe null handling
- Generic types for type-safe collections
- Native types for C interoperability

## Primitive Types

### Integer Types

#### `Int`
32-bit signed integer, equivalent to C's `int`.
```amlang
var count: Int = 42
var negative: Int = -10
```

#### `Long`
64-bit signed integer, equivalent to C's `long long`.
```amlang
var bigNumber: Long = 1234567890L
var timestamp: Long = System.currentTimeMillis()
```

### Boolean Type

#### `Bool`
Boolean type with values `true` or `false`.
```amlang
var isReady: Bool = true
var isComplete: Bool = false
```

### String Type

#### `String`
Immutable string type with UTF-8 encoding.
```amlang
var message: String = "Hello, World!"
var empty: String = ""
```

String methods:
- `length(): Int` - Returns string length
- `print()` - Prints to stdout
- `println()` - Prints with newline
- `toString(): String` - Returns self (for consistency)

### Character Type

#### `UShort`
Characters are represented by unsigned 16-bit integers.
```amlang
var letter: UShort = 'A'
var digit: UShort = '5'
```

## Comparing primitive values

The operators `==`, `!=`, `<`, `>`, `<=`, and `>=` require both
primitive operands to have the same base type. Convert one side with `as`
when comparing differently typed values. For equality, a nullable operand
can be compared with a non-null operand of the same base type. A null value
compares unequal to a present value.

```amlang
var three: Int = 3
var ln: Long? = 3L
var same = (three as Long) == ln
var asInt = three == (ln as Int) // Throws NullCastError if ln is null
var missing = ln == null
```

A numeric literal can take the other operand's numeric type. For example,
`ln == 3`, `d == 1` for a `Double`, and `u < 10` for a `UInt` compile.
A literal outside the target's range is a compile error. For example,
`u == -1` and `b == 300` for a `Byte` are errors. Conversion to an integer
requires a whole value. Hex literals must fit as numbers. For example,
`0xFF` means 255, so `b == 0xFF` fails for a `Byte` and works for a `UByte`.
Use `b == -1` to test a signed byte for −1.

Floating-point literals take the precision of the other operand, even when
written with an `F` suffix. With `var f = 3.3F` and `var d = 3.3`, both
`f == 3.3` and `d == 3.3F` are true. Comparing `f == d` requires a cast.

Members of instantiated generic types use their concrete types. For example,
comparing the `value: T` fields of a `Box<Int>` and a `Box<Long>` requires
a conversion. Two values of the same parameter `T` can still be compared.

Comparisons involving enums, object references, type parameters, and
`Any` follow their existing rules.

## Object Types

### `Object`
Base class for all non-primitive types.
```amlang
class Person : Object {
    override fun toString(): String {
        return "Person"
    }
}
```

All classes implicitly inherit from `Object` if no other base class is specified.

## Nullable types (v0.13.0)

Bare object and primitive types are non-null. Add `?` to allow null:

```amlang
var title: String = "Ready"
var optionalTitle: String? = null
var count: Int? = null
var displayTitle: String = optionalTitle ?? "Untitled"
```

Safe calls (`?.`) skip the member access when the receiver is null. The `??` operator supplies a fallback, including after a safe-call chain. Nullable-to-non-null conversions may introduce runtime null checks; handle null explicitly when it is an expected value.

`legacyObjectNullability` in `compilerFlags` and `#legacyObjectNullability` are rejected. Remove them from the root package and dependencies when migrating. See the [upgrade guide](../release-notes/RELEASE_NOTES_v0.13.0.md#upgrade-from-v0120).

A safe chain's result is null when any link is null, and is nullable even when
the last member isn't (`node?.kid?.n` is an `Int?`). `==`, `!=`, `!!` and `??`
after the chain apply to that result:

```amlang
node?.kid?.n == null    // true when node or node.kid is null
node?.kid?.n != 7       // true when either is null
node?.kid?.n!!          // throws when either is null
node?.kid?.n ?? -1      // -1 when either is null
```

Relational, arithmetic, bitwise and shift operators (`<`, `>`, `<=`, `>=`,
`+`, `-`, `*`, `/`, `%`, `&`, `|`, `^`, `<<`, `>>`) on such a result, on
either side, are a compile error: with a null link there is no number to
compute with. Give a default with `??`, or check for null first:

```amlang
node?.kid?.n < 5           // error: Operator '<' on a nullable value (node?.kid?.n is Int?)
(node?.kid?.n ?? 0) < 5    // OK
```

The same holds for a String `+` (and `+=`) with a safe chain whose result is a
String, on either side: there is no String to join when a link is null:

```amlang
"name: " + node?.kid?.name            // error: Operator '+' on a nullable value (node?.kid?.name is String?)
"name: " + (node?.kid?.name ?? "")    // OK
```

### Returning a nullable value

A function with a non-null return type may return a nullable expression. The
compiler checks the returned value at that point. A null throws
`NullAssignmentError` with the return location in the stack trace, and a
present value passes through unchanged. This also applies to lambda results and
to a generic return type that resolves to a non-null type in the current variant.

```amlang
fun nameOrThrow(name: String?): String {
    return name
}
```

An `if` or `when` value is nullable if any of its result branches can yield
null. Declare the return type nullable to pass that null back to the caller, or
use `??` to supply a fallback. An explicit `!!` throws `NullAssertionError` at
the assertion. A return already known to be non-null needs no conversion check.

### Nullable values in string templates

A string-template part can't be a nullable value (since 0.17.0, #798): a
`String?`, an `Int?` or other nullable primitive, a nullable enum, object,
interface or `T?`, or a safe chain's result, in either the `$x` or the `${...}`
form. Say what a null should print with `??`, or assert it isn't null with `!!`
(which throws `NullAssertionError` on null):

```amlang
var name: String? = null
var n: Int? = null
"name: $name"                       // error: Nullable value in a string template (name is String?): use '??' to give a default, or '!!'
"name: ${name ?? ""}"               // name: 
"n: ${n ?? 0}"                      // n: 0
"kid: ${node?.kid?.name ?? "-"}"    // kid: - when node, node.kid or its name is null
"name: ${name!!}"                   // throws NullAssertionError
```

The compiler doesn't narrow a local after a null check, so a part guarded by
`if (name != null)` still needs `!!` or `??`. `Any` is not a nullable type
here: `"${a}"` with `a: Any` is accepted and throws on null at run time.

In generic code the rule applies per instantiation, with the instantiation's
types: a generic class or function nobody instantiates is not checked, a `T?`
part is an error in every instantiation, and a plain `T` part is an error in
an instantiation whose `T` is nullable. The message names the instantiation:

```amlang
class Box<T> {
    fun show(x: T): String { return "${x}" }
}
new Box<Int>()        // fine
new Box<String?>()    // error: Nullable value in a string template (x is String? in Box<String?>): ...
```

### Nullable values in operators

A nullable primitive can be the operand of an arithmetic, bitwise or
relational operator, of `!` and of unary `-`, of `&&` and `||` (a `Bool?`), and
the condition of `if` and `while`. The right operand of `&&`/`||` is checked
only when it is evaluated, so `false && flag` doesn't throw when `flag` is null. Where a non-null value is needed
(an operator, a non-null parameter, `var y: Int = x`), the compiler converts it
with a runtime null check, as `x!!` would: a null throws a
`NullArgumentError`/`NullAssignmentError` instead of being read as 0. After a
null guard the check never fires:

```amlang
fun next(x: Int?): Int {
    if (x == null) {
        return 0          // or throw, continue, break
    }
    return x + 1          // x is not null here
}

if (count != null) {
    total = total + count * 2
}
```

There is no flow analysis: the check is made at each use, so a variable set
back to null after its guard throws at the next operator rather than being
accepted by the compiler. `==` and `!=` compare the nullable value itself
(`x == null`; `x == 5` is false when `x` is null). Use `x ?? 0` for a default
instead of a check. (Since 0.16.0; before, `x + 1` on an `Int?` was a C
compile error.)

## Type Inference

Am Lang supports type inference to reduce verbosity:
```amlang
// Explicit type
var message: String = "Hello"

// Type inferred as String
var message = "Hello"

// Type inferred as Int
var count = 42

// Type inferred as Long
var bigNum = 1234L
```

## Enums in an `Any`

An enum value stored in an `Any` remembers which enum it is, so `is` and `as`
tell a `Color` from an `Int` with the same number and from a member of another
enum:

```amlang
var a: Any = Color.blue
a is Color      // true
a is Other      // false, even if Other has a member with Color.blue's value
a as Color      // Color.blue
var n: Any = 2
n is Color      // false
n as Color      // throws "Can't cast Any to Color"
```

The `Any` still holds the enum's backing number: `a.toString()` prints it and
`a as Int` and `a is Int` work as before. A program can tell apart at most 255
enums this way (they are numbered in the order of their qualified names); a test
against an enum past that is a compile error naming the enum.

## Array Types

Arrays are declared with square brackets:
```amlang
var numbers: Int[] = new Int[10]
var names: String[] = ["Alice", "Bob", "Charlie"]
```

Reading `values[i]` has the declared element type. For example, indexing
`String[]` gives `String`, and indexing `String?[]` gives `String?`. Populate
reference slots before reading them through a non-null element type.
An unwritten slot in a sized object array initially contains null. A non-null
argument, assignment, return, cast, member access or template interpolation
checks the value and throws a catchable exception. A null comparison, `is`
or `??` can inspect the slot without requiring a non-null value.

An array literal or `new T[n]` reports the runtime out-of-memory error if
the array allocation fails.

### Array literals

An array literal `[a, b, c]` holds any expressions: constants, locals,
parameters, calls, enum values, `new` objects, string concatenation and `null`.
The elements are evaluated once each, left to right, and the array keeps its own
reference to each object element.

```amlang
var a = 5
var xs = [a, 2, Util.twice(3), a * a]   // Int[]
var names = ["x" + a.toString(), "y"]   // String[]
var boxes = [new Box(1), new Box(2)]    // Box[]
sum([a, 1])                             // as an argument
```

The element type comes from where the literal goes, when that has a type: a
declared variable or property (`var xs: Long[] = [a, 1]` holds Longs), a
parameter (`f([a, 1])` with `f(xs: Long[])`), or a return type. Otherwise it is
the elements' common type:

- elements of one type give that type;
- integers of the same signedness widen to the widest (`[i, 3L]` is `Long[]`),
  and `Float` with `Double` gives `Double`;
- objects widen to a base class or interface that another element has
  (`[new Derived(), new Base()]` is `Base[]`);
- a `null` element, or a nullable one, makes the element type nullable
  (`["y", null]` is `String?[]`).

Anything else, such as `Int` with `UInt`, `Int` with `Double` or two unrelated
classes, is an error that asks for a declared type, and so are an empty literal
(`var e: Int[] = []` is fine) and a literal of only nulls.

Arrays of arrays are written `Int[][]` (that is `Array<Array<Int>>`), allocated
with `new Int[][n]` and built from nested literals: `[[1, 2], [3]]`. `Int[]?[]`
is an array of nullable `Int` arrays.

## Type Casting

### Explicit Casting
```amlang
var obj: Object = "Hello"
var str: String = obj as String
```

### Type Checking

A type test returns `false` when safe access reaches a null receiver.
For example, `"${parent?.child is Child}"` includes `false` when
`parent` is null.

```amlang
if (obj is String) {
    // obj is automatically cast to String in this block
    obj.print()
}
```

## Generic Types

Generic types provide type safety for collections and containers:
```amlang
class List<T> {
    fun add(item: T) {
        // implementation
    }
    
    fun get(index: Int): T {
        // implementation
    }
}

var stringList: List<String> = new List<String>()
var intList: List<Int> = new List<Int>()
```

### Explicit type arguments on a call

A generic function can be given its type arguments at the call, with or
without a receiver: `List<Int>.newList<Int>()`, `Box<String>.lenOf<Int>(xs)`,
or, inside the class, just `lenOf<Int>(xs)` or `count<Int>(xs)`. The `<` must
touch the name, and the `>` must be followed by `(` or `.`; otherwise `<` and
`>` are comparisons, so `a<b`, `i<n` and `a<b && c>(d)` compare as written.
(`x<y>(z)` with no spaces reads as a call of `x`; write `x < y > (z)` for the
comparison.)

### Per-variant code

Use `#if T is Type` in a class body to select instance fields or ordinary
instance methods for a generic specialization. The left operand must name an
enclosing type parameter. Each branch can have several declarations.
`#else` is optional, `#endif` is required, and directives can be nested.
`#if` is not allowed inside a function body — there, use a plain
`if (T is Type)` instead (see below).

```amlang
class Slot<T> {
    #if T is Object
    private var items: T?[] = new T?[1]
    #else
    private var items: T[] = new T[1]
    #endif

    fun get(): T {
        if (T is Object) {
            return this.items[0]!!
        } else {
            return this.items[0]
        }
    }
}
```

`T is Object` matches classes, interfaces, arrays, function types and nullable
references. Primitive types, nullable primitives, structs and enums take the
other branch. In a class-body `#if`, only the selected branch contributes to
the variant's type checking, generated code, and field layout.

Inside a function body, `if (T is X)` on a type parameter is an expression —
a compile-time constant per variant with the meaning of the runtime `is` on a
value of `T` — usable in `if`, `else if`, `while` conditions and in `&&`, `||`,
`!`. A constant-false branch is neither checked nor rendered for that variant;
a constant-true branch drops its `else`. In an `else if` chain the false
branches are dropped, the first constant-true branch becomes unconditional,
and the first non-constant condition becomes the `if`. A type error in a
dropped branch is not reported for that variant, only where the branch is
live. For object bodies shared between variants, the branch is folded only
where every sharing variant agrees.

`T is Any` is always true, and `T is Object` follows the runtime `is` rules
above. `T is exact X` is true only when `T` is bound to exactly `X` as a
class. The same `is` / `is exact` forms work in class-body `#if`.

A type test on a type parameter ignores the nullability of `T`: `String?`
tests like `String`, `Int?` like `Int`, so `T is Int` and `T is exact Int` are
true for `T = Int?`, and `T is exact String` is true for `T = String?`. Any is
wider than Object, so `T is Object` is false for `T = Any` (and `Any?`), and
there is no primitive widening: `T is Long` is false for `T = Int`. Writing
`?` on the right-hand side of a type-parameter test (`T is String?`,
`T is exact Int?`, also inside `#if`) is a compile error — use `T is nullable`
instead.

`T is nullable` is true when the variant's `T` was written nullable
(`String?`, `Int?`, `Any?`, `S?`) and false otherwise. It combines with other
tests using `&&`, `||` and `!`, for example `if (T is String && T is nullable)`,
folds per variant exactly like `T is X`, and is allowed in class-body `#if`.
`T is exact nullable` and `T is nullable X` are compile errors. `nullable` is
contextual — special only directly after `is`; everywhere else it is an
ordinary identifier. On a value, `v is nullable` is a compile error too; use
`v == null`. (`v is X?` on a value is accepted and the `?` is ignored, so it
means the same as `v is X`.)

Value tests are unaffected by all of this: `v is X` on a value stays a runtime
test (a null value is not an `X`), with the static folding described below.

The same folding applies to `v is X` on an ordinary variable whenever v's
static type already decides the answer, in non-generic code too:
`s: String` gives `s is Object` = true and `d: Dog` gives `d is Animal` = true
(both folded); `i: Int` gives `i is String` = false, folded, with a warning
"`is` test is always false" with file and line. `a: Animal` against
`a is Dog`, `s: String?` against `s is Object`, `x: Any` against `x is Int`
and an interface-typed operand stay runtime tests, because the value decides.
Folded branches follow the same rules as above, and a side effect in the
tested expression (`f() is X`) is still evaluated exactly once.

In v1, `Object` and `Any` tests preserve shared bodies for non-nullable
reference variants. Nullable references keep concrete bodies so they preserve
nulls when reading selected fields. Other class-parameter tests generate
concrete bodies so two reference variants can take different branches.

A type-parameter test is also recognized inside call arguments, index
expressions and lambda bodies of a member access (`this.id(T is Object)`,
`this.run(() => { if (T is nullable) … })`), and a method's own type
parameter is visible inside lambdas of that method (`fun m<U>`), in both
instance and static methods. A test that can disagree between variants sharing a body
(`T is nullable`, `T is exact X`) forces concrete per-variant bodies, also when
it appears inside a lambda.

### Struct literals in generic code

A struct literal takes its type from the specialized type of its destination.
For example, with `struct Point { var x: Int }` and a constructor
`class Box<T>(var value: T) {}`, `new Box<Point>({ x: 5 })` gives the
literal the type `Point`. An explicit generic method argument or another
typed argument can establish the type the same way. This also works for a
return or assignment whose type parameter resolves to a struct. Provide
enough type information to select the struct before checking its fields.

### Type parameters cannot be shadowed

A type parameter is in scope for its whole class (and its whole generic
function, including lambdas inside it). Declaring a local variable
(`var`/`const`), a function or constructor parameter, a lambda parameter, a
`for`/`each` loop variable or a `catch` variable with the same name is a
compile error with file and line:

```
`T` shadows the type parameter T
```

This applies everywhere, not only where `is` is used, so that `T is X` is
never ambiguous. Fields are not affected: a field named like a type parameter
is a value, accessed as `this.T`. The same name outside the type parameter's
scope — for example a local `T` in a non-generic function — is fine.

### Type arguments must match

A scalar `Int` converts to `Long` where a `Long` is expected, but an `Int[]`
does not pass as a `Long[]`, nor a `List<Int>` as a `List<Long>` (or as an
`Iterable<Long>`). A generic's elements are stored at their own width, and
passing the container doesn't convert them, so the callee would read the
memory wrongly. The same goes for `Int` against `Int?` (`Int[]` as `Int?[]`,
`List<Color>` as `List<Color?>`): a nullable value is stored with a null flag.
These are compile errors (since 0.16.0):

```
Unable to convert Int[] to Long[]: its Int elements are stored differently from Long, ...
```

Copy element by element into a new array or list of the expected type, or
declare it with that type from the start. The other signedness of the same
width is allowed (`Byte[]` as `UByte[]`, `Int[]` as `UInt[]`), because it reads
the same bits a converted copy would hold.

Object type arguments must match too: a `List<Dog>` does not pass as a
`List<Animal>`, because the callee could add a `Cat` to it, which the caller
would then read as a `Dog`. A plain `Dog` still passes as an `Animal`, and a
`List<String>` passes as a `List<String?>`.

## Native Types

Native types map directly to C types for interoperability:

```amlang
primitive native class Int {
    override native fun toString(): String
}

primitive native class CPointer {
    native fun deref(): Object
}
```

## Type Compatibility

### Inheritance Hierarchy
```amlang
class Animal { }
class Dog : Animal { }

var animal: Animal = new Dog()  // OK - upcast
var dog: Dog = animal           // Error - downcast requires explicit cast
```

### Interface Implementation
```amlang
interface Drawable {
    fun draw()
}

class Circle : Drawable {
    override fun draw() { }
}

var drawable: Drawable = new Circle()  // OK
```

## Type Annotations

### Variable Type Annotations
```amlang
var name: String        // Declaration without initialization
var age: Int = 25       // Declaration with initialization
var height: Double      // Must be initialized before use
```

### Function Parameter Types
```amlang
fun greet(name: String, age: Int): String {
    return "Hello ${name}, you are ${age} years old"
}
```

### Function Return Types
```amlang
fun getName(): String {
    return "Alice"
}

fun processData() {  // Inferred void return - no explicit return needed
    // process data
    // no return statement
}

fun calculate(): Int {
    return 42
}
```

**Note**: Functions cannot explicitly return void with a `return void` statement. Functions without return statements or return type annotations are inferred to return void.

## Type Conversions

### Automatic Conversions
Limited automatic conversions are supported:
```amlang
var num: Long = 42  // Int to Long is automatic
```

### Explicit Conversions
```amlang
var str: String = "123"
var num: Int = str.toInt()

var obj: Object = 42
var num: Int = obj as Int
```

## Special Types

### `void`
Represents no return value:
```amlang
fun printMessage() {
    "Hello".print()
    // No return statement needed for void functions
}
```

### Function Types
Functions are first-class citizens:
```amlang
var operation: (Int, Int) -> Int = add
fun add(a: Int, b: Int): Int {
    return a + b
}
```

## Type System Examples

### Basic Types Example
```amlang
namespace TypeExample {
    class TypeDemo {
        static fun main() {
            // Primitive types
            var count: Int = 42
            var flag: Bool = true
            var message: String = "Hello"
            
            // Nullable primitive types only
            var optionalInt: Int? = null
            
            // Type inference
            var inferred = "This is a string"
            
            // Arrays
            var numbers = new Int[] {1, 2, 3, 4, 5}
            
            // Object types
            var person: Person = new Person("Alice", 25)
        }
    }
    
    class Person(private var name: String, private var age: Int) {
        
        fun getName(): String {
            return this.name
        }
        
        fun getAge(): Int {
            return this.age
        }
    }
}
```

### Generic Types Example
```amlang
namespace GenericExample {
    class Container<T>(private var value: T) {
        
        fun getValue(): T {
            return this.value
        }
        
        fun setValue(value: T) {
            this.value = value
        }
    }
    
    class Main {
        static fun main() {
            var stringContainer: Container<String> = new Container<String>("Hello")
            var intContainer: Container<Int> = new Container<Int>(42)
            
            stringContainer.getValue().print()
            intContainer.getValue().toString().print()
        }
    }
}
```

## Type Safety Benefits

1. **Compile-time Error Detection**: Type errors are caught at compile time
2. **IntelliSense Support**: Better IDE support with type information
3. **Refactoring Safety**: Type information helps with safe refactoring
4. **Documentation**: Types serve as documentation for function contracts
5. **Performance**: No runtime type checking overhead

## Best Practices

1. **Use Type Inference**: Let the compiler infer obvious types
2. **Explicit Nullable**: Always explicitly mark nullable types
3. **Prefer Immutable**: Use `const` when values don't change
4. **Meaningful Names**: Use descriptive type and variable names
5. **Null Checks**: Always handle nullable types safely

## Next Steps

- Learn about [Variables and Constants](./05-variables-constants.md)
- Explore [Classes and Objects](./06-classes-objects.md)
- Understand [Functions](./10-functions.md)
