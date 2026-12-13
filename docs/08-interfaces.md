# Interfaces

An interface declares methods that implementing classes make available.
Each method can declare a signature alone or supply a default block or
expression body. Default methods are ordinary instance methods. They cannot be
static, private, or suspend.

```amlang
interface Named {
    fun name(): String

    fun greeting(): String {
        return "Hello, " + this.name()
    }
}

class Guest : Named {
    override fun name(): String {
        return "guest"
    }
}
```

Both `new Guest().greeting()` and a call through a `Named` reference return
`"Hello, guest"`. A class can provide its own `override fun greeting()`.
Calls through an interface and calls from within defaults use the receiver's
runtime implementation.

Inside a default, `this` has the interface type. The body can call methods
declared by the interface and its parent interfaces, along with Object and
AnyInterface methods such as `equals`, `toString`, `hash`, and `getClassRef`.
Lambdas can capture `this`. The interface has no fields, and access to
implementation-specific members is a compile error. In a generic interface,
the default body can use the interface's type parameters.

A class method, including one inherited from a superclass, takes precedence
over the interface default. A sub-interface must use `override` to redeclare
an inherited method, with or without a body. A redeclaration with the same
parameter types must keep the inherited return type. An `override` must
match a method in the interface hierarchy, including AnyInterface.
When two inheritance paths reach
the same default declaration, both share that default. If two unrelated
defaults match the same signature, the implementing class must resolve the
conflict by providing the method.

A default from one interface can fulfill an abstract declaration with the same
signature from another interface. AmLang provides no `super<I>.f()` syntax
for selecting an interface body explicitly from an override.

An interface value can be passed, returned, or stored as `Object`. The
conversion preserves the implementing object's identity and runtime type.
Converting a nullable interface to `Object?` also preserves null.

An implementing class must fulfill the full interface hierarchy, including
methods inherited through parent interfaces. For example, `TreeSet<T>`
implements `Set<T>` and supplies `iterator()` from `Iterable<T>`.

A class that leaves a method for its descendants must declare it with
`abstract fun`. For example, write `open class Base : Named { abstract fun
name(): String }` when only subclasses provide `name`. Both compilers reject
`new` for a class declaring an abstract method. A concrete descendant must
supply the inherited abstract methods.

When compiling with V2, use the matching core runtime header. It provides the
interface-to-Object conversion and checked table lookup used in generated C.
