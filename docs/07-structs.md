# Structs

A `struct` is a value type: a fixed group of fields stored inline, with no
object header, no reference counting and no garbage. It maps to a C struct.
This page is the reference for how structs behave.

```amlang
struct Point {
    var x: Int
    var y: Int
    fun sum(): Int { return x + y }
}

var p: Point = { x: 1, y: 2 }   // a struct literal makes a new struct
var q: Point                    // all fields zero
```

## Declaring a struct

- Fields are primitives (`Int`, `Long`, `Double`, `Bool`, `Byte`, ...) or other
  structs, embedded by value (`struct Line { var a: Point  var b: Point }`).
  A field can't be an object, a `String`, an array or a nullable struct
  (`Point?`): "A struct can't have a nullable struct field".
- No inheritance, no interfaces, no static properties.
- `Am.Lang` is imported automatically.
- A struct can have methods (see [Methods](#methods)).

A struct can be a local, a parameter, a return value, a class property
(`var pt: Point`, also `const` and `static`), an array element
(`new Point[10]`) and a type argument (`List<Point>`).

## Sharing and copying

Assigning a struct from one local or parameter to another **shares** it: both
names are the same struct. Only a struct literal `{ ... }` makes a new one.
Sharing is within one block: assigning to a variable declared in an outer block
copies (see [below](#assigning-to-a-variable-of-an-outer-block)).

```amlang
var a: Point = { x: 1, y: 2 }
var b = a          // b is a
b.x = 5            // a.x is 5 too
b = { x: 9, y: 9 } // b is a new struct; a is unchanged
```

A struct **parameter** is the caller's struct. A store into it, a compound store,
`++`/`--` and a method call on it change the caller's struct. Assigning the whole
parameter points it at another struct and leaves the caller's alone:

```amlang
fun move(p: Point) { p.x = 5 }        // changes the caller's struct
fun swap(p: Point, q: Point) {
    p = q                             // p is now q; the caller's struct is unchanged
    p.x = 7                           // changes q's struct
}
```

A struct is **copied** where it is stored or leaves the function:

| Where | What happens |
|---|---|
| `o.pt = a`, `Holder.spt = a`, `arr[i] = a` | the field, static or element gets a copy |
| `return a` | the caller gets a copy |
| a lambda capturing `a` | the lambda gets a copy when it is made (see [Lambdas](#lambdas)) |
| `var b = o.pt`, `var b = Holder.spt`, `var b = arr[i]` | b is a copy: the object or array could be freed while b still pointed into it |
| `f(o.pt)`, `f(arr[i])` | the callee gets a copy |
| `var b = c`, `f(c)` with c `const` or captured | a copy (a const struct is never shared by a writable name) |
| `b = c` with b declared in an outer block | b gets a copy of its own |

A store **through** a member changes the struct it is made on, in place, wherever
it lives: `o.pt.x = 1`, `Holder.spt.x += 1`, `arr[i].x++`, `o.a.b.x = 2`,
`o.pt.setX(1)`.

To copy explicitly, write a literal:

```amlang
var c: Point = { x: a.x, y: a.y }   // c is a new struct with a's values
```

### Assigning to a variable of an outer block

Sharing happens only within one block. Assigning a struct to a local or
parameter declared **outside** the current block (an enclosing `if`, loop body
or function body) copies: the variable gets storage of its own holding the
value. So a variable never shares a struct of an inner block or of one loop
iteration, and a parameter assigned in an inner block never changes the
caller's struct:

```amlang
var first: Point
var outer: Point
for (i = 0 until 3) {
    var t: Point = { x: i, y: 0 }
    if (i == 0) { first = t }   // a copy: after the loop first.x is 0
    var same = t                // same block as t's declaration: shares t
}
if (ready) {
    var inner: Point = { x: 7, y: 8 }
    outer = inner               // a copy
    inner.y = 9                 // outer.y is still 8
}

fun f(p: Point, q: Point) {
    p = q                       // same block as the parameters: p is q
    if (c) {
        p = q                   // inner block: p gets its own copy of q;
        p.x = 1                 // neither q nor the caller's struct changes
    }
}
```

`suspend` functions keep their struct parameters and locals in their saved
state, so across a suspension point they are copies.

## Methods

`this` in a struct method is the struct the method is called on, not a copy. A
store through `this` or a bare field name changes the receiver in place, whether
it is a local, a parameter, a field, a static, an array element or a nested
struct:

```amlang
struct Counter {
    var n: Int
    fun inc(): Int {
        n++
        return n
    }
    fun get(): Int { return n }
    fun copy(): Counter { return this }   // returns a copy
}

var c: Counter
c.inc()                // c.n is 1
holder.counter.inc()   // changes holder's struct
arr[2].inc()           // changes the element
var d = c.copy()       // a copy: d.inc() leaves c alone
```

`var r = this` in a method shares `this`, like any other local assignment; build
a new struct with a literal (`var r: Counter = { n: n }`) to change a copy.

### Which methods change `this`

The compiler works out which methods change `this`; there is no keyword. A method
changes `this` when it:

- stores a field of `this` (`x = 1`, `this.x = 1`, `a.x = 1` for a struct field
  `a`, a compound store, `++`/`--`),
- assigns `this` (`this = q`) or shares it (`var b = this`),
- calls a method that changes `this` on `this` or on a struct field of it
  (`inc()`, `this.inc()`, `a.inc()`),
- passes `this` or a struct field of it as an argument (the callee shares it), or
- is `native`.

This is followed through calls between the struct's methods. Every other method
only reads `this`, and can be called on a const or captured struct.

## Const structs

A `const` struct, a local or a class property, can't be changed:

```amlang
const p: Point = { x: 1, y: 2 }
p.x = 5        // Cannot assign to 'p.x': 'p' is const
p.x++          // the same, also +=, --, and nested stores (l.a.x = 1)
p = q          // Can't assign to constant variable p
p.inc()        // Cannot call 'inc' on 'p': 'inc' changes the struct and 'p' is const

p.x + p.sum()  // reading and read-only methods are fine
var c = p      // a copy, which can be changed
c.inc()
move(p)        // the callee gets a copy
```

A const property (`const pt: Point` in a class) is the same outside its
initializer, `init` block and constructor: `h.pt.x = 5` is
"Cannot assign to 'h.pt.x': 'pt' is const". The item of an `each` loop is
read-only, so over structs it is const too: in `each (e in points)`, `e.x = 5`
and `e.inc()` are errors (they would change a copy); write `points[i].x = 5`
in a `for` loop instead.

## Lambdas

A lambda captures a struct **by value**: it takes a copy when it is made, and
later changes to the original don't reach it. Inside the lambda the captured
struct is const, like every captured variable: a field store or a call of a
method that changes `this` is a compile error.

```amlang
var p: Point = { x: 1, y: 2 }
var f = () => { return p.x }   // f's copy has x = 1
p.x = 5
f()                            // 1

var g = () => {
    p.x = 3        // Cannot assign to 'p.x': 'p' is a captured struct, and a lambda captures variables by value
    p.inc()        // Cannot call 'inc' on 'p': 'inc' changes the struct, 'p' is a captured struct, and a lambda captures variables by value
    var q = p      // a copy of the capture, which can be changed
    q.inc()
    return q.x
}
```

The same holds for `this` in a lambda made in a struct method: it is the struct's
captured copy, so `() => { x = x + 5  return x }` is an error. Copy it to change
it: `() => { var c = this  c.x += 5  return c.x }`.

Passing a captured struct to a function gives the function a copy.

## Nullable structs

A struct type with `?` can hold null. A `Point?` is a pointer to a `Struct<Point>`
box (the allocation `p as Any` and struct-typed class properties use), NULL for
null; a plain `Point` is never null (`p == null` is false).

```amlang
var p: Point = { x: 1, y: 2 }
var q: Point? = null      // no box
q = p                     // a box holding a copy of p
p.x = 10                  // q is unchanged
q!!.x = 5                 // changes the boxed value in place
var r: Point = q!!        // a copy; NullAssertionError if q is null
var x = q?.x              // Int?, null when q is null
var d = q ?? p            // the value, or the fallback
```

Storing a `Point?` into another `Point?` slot (assignment, argument, return value,
field, static, array or list element, a lambda's capture, `Box<Point?>`) copies
the struct into a new box or stores null: `var b = a; b!!.x = 9` leaves `a`
unchanged. A `Point?` where a `Point` is expected is checked at run time.
`q1 == q2` compares the values; two nulls are equal. `q as Any` stores a copy in a
new box; `a as Point?` and `a as Point` read it back.

## Limitations

- No `toString()`, `hash()` or `equals()` of their own, and no serialization.
- No generic structs.
- A struct in a string template (`"${p}"`) is a compile error.

## C translation

`struct Point { var x: Int  var y: Int }` in namespace `Geo` becomes
`struct Geo_Point { int x; int y; };`. A struct local is a pointer to storage in
the function's frame (`struct Geo_Point * var_p`); sharing copies the pointer,
copying copies the struct into storage of the target's own. A struct class property or static is a `Struct<Point>`
box; a store through it writes into the box.

## History

- 0.17.0: struct locals and parameters share within a block, and an assignment
  to a variable of an outer block copies; a parameter is the caller's struct.
  In 0.16.x, `var b = a` copied, and a function that changed a struct parameter
  changed its own copy.
- 0.17.0: const structs, `each` items and captured structs can't be changed;
  which methods change `this` is inferred.
- 0.17.0: nullable structs (`Point?`).
