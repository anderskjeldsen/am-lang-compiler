# AmLang v0.17.0 Release Notes

**Release Date:** 2026-12-05

v0.17.0 settles how structs and lambdas behave. Struct locals and parameters now share instead of copying, so a function can change the caller's struct; `const` structs and everything a lambda captures can't be changed; and writing to a captured variable, which used to be silently lost, is a compile error. Binary operators follow C's precedence. Nullable structs (`Point?`) are new. A nullable value in a string template, and an operator on a nullable safe-chain result, are compile errors instead of printing nothing or computing with 0. Around forty fixes complete the release, most of them code that compiled and did the wrong thing, or crashed the compiler.

**Upgrade attention:** several changes alter what existing code does without a compile error, the struct ones above all. Read [Upgrade attention](#upgrade-attention) before upgrading, and upgrade `am-lang-core` to 0.17.0 at the same time; see [Upgrading](#upgrading-to-v0170).

## Upgrade attention

### A captured variable is const inside a lambda (#882)

A lambda captures locals and parameters by value: it gets a copy when it is made, and may run after the function has returned. Writing to a captured variable compiled, changed only the lambda's copy and was lost. It is now a compile error, for `=`, the compound assignments, `++` and `--`, and a field of a captured struct.

Before (compiled; printed 1, 1, 1 and `n` stayed 0):

```aml
var n = 0
var inc = () => {
    n = n + 1       // error now: Cannot assign to captured variable 'n': a lambda captures variables by value
    return n
}
```

After: keep state that must survive between calls in an object, a field of the class or a small holder:

```aml
class Counter { var n: Int = 0 }

var c = new Counter()
var inc = () => {
    c.n = c.n + 1   // fine: written through the reference
    return c.n
}
```

Still allowed: the lambda's own parameters and locals (copy a capture into one to change it: `var m = n  m++`), members of the enclosing object, bare or with `this.` (`count += 1`), and properties and methods of a captured object (`box.n = 1`, `list.add(x)`).

### Struct locals and parameters share; a function can change the caller's struct (#886)

In v0.16, `var b = a` copied a struct and a function that changed a struct parameter changed its own copy. Now assignment between struct locals and parameters **shares** the struct, and a struct parameter **is** the caller's struct. Only a struct literal `{ ... }` makes a new one.

```aml
var a: Point = { x: 1, y: 2 }
var b = a
b.x = 5              // v0.16: a.x was 1. Now a.x is 5: b is a.

fun move(p: Point) { p.x = 5 }
move(a)              // v0.16: a was unchanged. Now a.x is 5.
```

To get an independent copy, write a literal:

```aml
var c: Point = { x: a.x, y: a.y }   // a new struct with a's values
```

A struct is still **copied** where it is stored or leaves:

- into a class field, a static or an array element (`o.pt = a`, `Holder.spt = a`, `arr[i] = a`), and when read from one (`var b = o.pt`, `f(arr[i])`);
- `return a` returns a copy;
- a lambda takes a copy of a struct it captures when it is made;
- assigning to a variable declared in an **outer block** copies. Sharing is within one block, so an outer variable never points at an inner block's or a loop iteration's struct:

```aml
var first: Point
for (i = 0 until 3) {
    var t: Point = { x: i, y: 0 }
    if (i == 0) { first = t }   // a copy: after the loop first.x is 0
}

fun f(p: Point, q: Point) {
    p = q                       // same block as the parameters: p is q (the caller's struct is untouched)
    if (c) {
        p = q                   // inner block: p gets its own copy of q
    }
}
```

Assigning a whole parameter (`p = q`) never changes the caller's struct. `suspend` functions keep their struct parameters and locals in their saved state, so they are copies across a suspension point.

**What to check:** a function that changes a struct parameter expecting the caller's struct to stay as it was, and `var b = a` followed by changes to `b` that `a` should not see. Copy with a literal in both cases.

### Const structs, captured structs and methods that change `this` (#883, #840)

A `const` struct (a local or a class property), the item of an `each` loop, and a struct a lambda captured can't be changed. v0.16 checked only reassignment, so `const p: Point = { x: 1 }; p.x = 5` compiled and changed it.

```aml
const p: Point = { x: 1, y: 2 }
p.x = 5        // error: Cannot assign to 'p.x': 'p' is const
p.x++          // the same, also +=, -- and nested stores (l.a.x = 1)
p.inc()        // error: Cannot call 'inc' on 'p': 'inc' changes the struct and 'p' is const

p.x + p.sum()  // reading and read-only methods are fine
var c = p      // a copy, which can be changed
c.inc()
move(p)        // the callee gets a copy
```

Which methods change `this` is inferred; there is no keyword. A method changes `this` when it stores a field of `this`, assigns or shares `this`, calls such a method on `this` or a struct field of it, passes `this` or a struct field of it as an argument, or is `native`.

In an `each` loop over structs, `e.x = 5` and `e.inc()` are errors (they changed a copy); use an index: `points[i].x = 5`.

In a lambda made in a struct method, `this` is the struct's captured copy (#840). Writing to it used to change a per-call copy, so `() => { x = x + 5  return x }` printed 6 then 6. It is now an error; copy first:

```aml
struct Acc {
    var x: Int
    fun adder(): () => Int {
        // was: return () => { x = x + 5  return x }   (error now)
        return () => { var c = this  c.x += 5  return c.x }
    }
}
```

### The `ref` parameter modifier is removed (#691)

`fun change(ref p: Point)` was accepted but never implemented: the struct was still copied, so changes never reached the caller. `ref` is now a parse error (and an ordinary name). Remove it: since #886 a plain struct parameter is the caller's struct, which is what `ref` promised.

```aml
fun change(ref p: Point) { p.x = 5 }   // before: parse error now
fun change(p: Point) { p.x = 5 }       // after: changes the caller's struct
```

### Binary operators have C's precedence (#483, #484, #485)

`&&` binds tighter than `||`, and `&`, `^`, `|` and `??` have levels of their own. Tightest to loosest: `* / %`, `+ -`, `<< >>`, `??`, `< <= > >=`, `== !=`, `&`, `^`, `|`, `&&`, `||`. All are left-associative except `??` (`a ?? b ?? c` is `a ?? (b ?? c)`).

| Expression | v0.16 | v0.17 |
|---|---|---|
| `a && b \|\| c` | `a && (b \|\| c)` | `(a && b) \|\| c` |
| `6 + 3 & 1` | `6 + (3 & 1)` = 7 | `(6 + 3) & 1` = 1 |
| `r << s \| g` | `r << (s \| g)` | `(r << s) \| g` |
| `x + y ?? d` | `x + (y ?? d)` | `(x + y) ?? d` |
| `2 + 7 % 3` | `(2 + 7) % 3` = 0 | `2 + (7 % 3)` = 3 |

As in C, `x & 1 == 0` is `x & (1 == 0)`, an error on an `Int`: write `(x & 1) == 0`. `^^` is now `^`. Code that changes meaning: `a && b || c` with `a` false and `c` true; `&`, `^`, `|` next to arithmetic, a shift or a comparison; `x + y ?? d`. Add parentheses where you meant the old grouping.

### A nullable value in a string template is a compile error (#798)

A null part printed nothing for a `String?` and threw for an `Int?`, an enum or a field. Now any nullable part (`String?`, `Int?`, `Color?`, `Kid?`, an interface, `T?`, a nullable call result, a safe chain) is an error:

```aml
var name: String? = null
"name: $name"              // error: Nullable value in a string template (name is String?): use '??' to give a default, or '!!'
"name: ${name ?? ""}"      // after: name:
"kid: ${a?.kid?.s ?? "-"}" // after
"name: ${name!!}"          // after: throws NullAssertionError on null
```

The compiler doesn't narrow a local after `if (name != null)`, so a guarded part needs `!!` or `??` too. In generic code the check is per instantiation: `"${x}"` with `x: T` is an error in `Box<String?>` and fine in `Box<Int>`.

### Operators on a nullable safe-chain result are compile errors (#603, #597)

`<`, `>`, `<=`, `>=`, arithmetic, bitwise and shift operators, and a String `+`, with a safe chain's result as either operand, are errors. With a null link there is no value to compute with, and v0.16 gave a null `Bool?`, 0, a gcc error or a crash.

```aml
a?.kid?.n < 5                 // error: Operator '<' on a nullable value (a?.kid?.n is Int?)
(a?.kid?.n ?? 0) < 5          // after
"y" + a?.kid?.s               // error: Operator '+' on a nullable value (a?.kid?.s is String?)
"y" + (a?.kid?.s ?? "")       // after
```

`==`, `!=`, `!!` and `??` on the chain are unchanged.

### Other changes in behaviour

- **An if/when value whose branches are different classes has their common base class** (#777). `var v = if (c) new A() else new B()` was typed `A`, so `v.name()` called A's method on a B. Now it is their nearest common base (`Am.Lang.Object` for unrelated classes): a member only one branch has is a compile error, and with a declared type every branch must be assignable to it (`var v: A = if (c) new A() else new B()` is rejected).
- **Returning null through a non-null return type throws** (#778, #785). `fun ro(o: Foo?): Foo { return o }` returned NULL and crashed later; `return a` with a null `Int?` from an `Int` function returned 0. Both now throw `NullAssignmentError` at the return. Declare the return type nullable where null is a valid result.
- **Enum members take the enum's backing type, and a hex literal isn't sign-extended into a `ULong` or `Long`** (#694, #695). `enum E<ULong> { a = 0x80423661 }` is 2151822945, not a negative number.

## Nullable structs

```aml
var p: Point = { x: 1, y: 2 }
var q: Point? = null
q = p                     // a box holding a copy of p
q!!.x = 5                 // changes the boxed value; p is unchanged
var x = q?.x              // Int?, null when q is null
var d = q ?? p
```

`Point?` holds null or a copy of a struct in a box of its own. `!!`, `??`, `?.`, `as` and `==` work on it, as do `Point?` fields, parameters, returns, arrays, lists and lambda captures. Every store into another `Point?` copies the value. A struct can't have a nullable struct field.

## Bare members in lambdas

```aml
class Counter {
    var count: Int = 0
    var tag: String = "c"
    fun label(): () => String { return () => "${tag}-${count}" }
    fun adder(): () => Int { return () => { count += 1  return count } }
}
```

A bare member of the enclosing class in a lambda means `this.member`, as a bare call already did; a bare static (also a base class's) means `Owner.name`. A local or parameter of the same name wins. A lambda that uses a member captures the object; stored in a field of that same object it makes a reference cycle. In a static function's lambda an instance member is an error.

## Smaller additions

- **Structs in more places:** a suspend function can take and return a struct, and a struct local survives a suspension; `a is Point` on an `Any` tests for a boxed `Point`; two `Any`s holding equal structs compare equal.
- **`each` over an array walks it by index** without allocating an iterator.
- **Escaped character literals** (`'\n'`, `'\t'`, `'\0'`, `'\''`, ...) parse.
- **Docker builds and tests run as the calling user on Linux** (a `dockerTest` image labelled `amlang.nonroot`), so no root-owned files are left in `builds/` and `test-builds/`.
- **am-lang-core 0.17.0** adds the `amigaos-wos` platform (AmigaOS with a PowerPC card under WarpOS).

## Fixes

- **Wrong values:**
  - A call of the function value a call returned (`mk()(4)`, `fs.get(0).get(0)(4)`) didn't call it and gave its argument.
  - `a ?? b` with both `Int?` and both null gave 0 instead of null; `var x: Int = a ?? b` didn't compile.
  - `a?.kid?.ms ?? d` with a null last link didn't give `d`.
  - `||` or `&&` directly in a string template printed the wrong Bool, or segfaulted.
  - A struct compared with null segfaulted; it is now `false` for `==` and `true` for `!=`, and `null == x` parses.
  - A lambda that changed a captured `Point?` carried the change into its next call.
- **Crashes and leaks in generated code:**
  - A nullable struct (`Point?`) segfaulted on `null`.
  - A class's struct properties weren't freed with the instance.
  - A call's temporary in a declaration was held to the end of the block.
  - A struct returned through a helper in an include cycle didn't compile with gcc 14+.
- **Code that now compiles:**
  - A lambda as a base-constructor argument (`class S : B(() => 9)`).
  - A lambda in a static function of a generic class.
  - `each` over an array literal, and over a `List` field written bare.
  - `t += a?.kid?.n ?? 1`, and `hn?.s ?? d` with a struct `s`.
  - A literal `null` argument to a generic call (`gm<Int>(1, null)`).
  - A bare static inherited from a base class.
  - A generic class whose type parameter is named like a class of its namespace.
  - A struct type argument held in a `T`-typed property of a generic class.
- **Compiler crashes and errors:**
  - `return new A(x).b() || new A(y).b()`, a local lambda shadowing a function-typed member, a generic function implementing a non-generic interface function, and a missing argument no longer crash the compiler.
  - A struct in a string template gives "A struct can't be used in a string template" instead of "Method 'toString' not found".
  - `new X(...)` validates the constructor's arguments like any other call.
  - A struct passed as `Any` is "Unable to convert" at its line.
  - An error in a `when (x)` subject is reported on its line.
  - The compiler no longer prints a stray `ggg` line.
- **Tools:**
  - A `dockerTest` run with failing tests fails `amlc test`; it used to exit 0.

The full list is in the changelog.

## Upgrading to v0.17.0

1. **Upgrade `am-lang-core` to 0.17.0.** Its tests follow the new struct, lambda and template rules, and it adds the `amigaos-wos` platform.
2. **Review struct code** (#886). Look for functions that change a struct parameter and callers that expect their struct unchanged, and for `var b = a` where `b` is then changed independently. Copy with a literal: `var c: Point = { x: a.x, y: a.y }`.
3. **Fix the new compile errors:**
   - **Captured variables:** move state a lambda changes into an object, or change a local copy.
   - **Const and captured structs:** copy before changing (`var q = p  q.inc()`); in an `each` over structs, use an index.
   - **`ref` parameters:** remove `ref`.
   - **String templates:** add `?? default` or `!!` to every nullable part.
   - **Safe chains in operators:** add `?? default` or check for null first.
   - **if/when values of different classes:** declare the common type, or call only members it has.
4. **Check operator grouping.** Search for `&&` and `||` in one expression, and `&`, `|`, `^` or `??` next to other operators. Add parentheses where the old grouping was intended.
5. **Declare nullable return types** where a function returns null through a non-null type; that now throws `NullAssignmentError`.
6. **Rebuild and run your tests.**

Upgrading from v0.15.0 or earlier? Work through the [v0.16.0 upgrade steps](RELEASE_NOTES_v0.16.0.md) first.

## Known limitations

- **No narrowing after a null check.** `if (s != null)` doesn't make `s` non-null, so a template part or operator still needs `!!` or `??`.
- **`??` with a non-nullable primitive on the left** gives the fallback when the value is 0 (#831).
- **An `Any`-typed property passed as an argument** can be freed if the callee clears the property (#930).
- **A lambda returning a lambda with an inferred type** fails to compile (#880).
- **`each (x in (maybe ?? items))`** crashes the compiler (#851).
- **An unchecked build's division by zero is undefined behaviour in C.** Test with `amlc test`, which checks.

## Full changelog

See [CHANGELOG_v0.17.0.md](CHANGELOG_v0.17.0.md) for every change since v0.16.0.
