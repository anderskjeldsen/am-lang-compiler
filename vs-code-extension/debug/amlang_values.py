"""Read-only summaries for the am-lang-core libc ABI used by amlc -debug."""
import json

MAX_ITEMS = 16
MAX_BYTES = 256
HIDDEN = ("__var", "__res", "__fun_ptr", "__direct_res", "prop___", "__returning")

# core.h: _ctype order and the corresponding _value union members.
ELEMENTS = (
    "aobject *", "long long", "int", "short", "signed char", "unsigned long long",
    "unsigned int", "unsigned short", "unsigned char", "float", "double", "bool",
    "nullable_value",
)
PRIMITIVES = {
    0x80: "char_value", 0x84: "uchar_value", 0x90: "short_value", 0x94: "ushort_value",
    0xa0: "int_value", 0xa4: "uint_value", 0xb0: "long_value", 0xb4: "ulong_value",
    0xa8: "float_value", 0xb8: "double_value", 0xc0: "bool_value",
}
BOXED = {
    "Am.Lang.Int": "int_value", "Am.Lang.Long": "long_value",
    "Am.Lang.Bool": "bool_value", "Am.Lang.Double": "double_value",
}


def local_name(name):
    return name[4:] if name.startswith("var_") else name


def nullable(reader, val, depth=0):
    flags = reader.number(reader.member(val, "flags"))
    if flags & 2:  # PRIMITIVE_NULL
        return "null"
    data = reader.member(val, "value")
    if flags & 0x80:
        member = PRIMITIVES.get(flags & 0xfc)  # ignore enum tag and nullable bits
        return reader.scalar(reader.member(data, member)) if member else "<unknown primitive>"
    return obj(reader, reader.member(data, "object_value"), depth)


def obj(reader, val, depth=0):
    if reader.is_null(val):
        return "null"
    header = reader.member(val, "class_ptr")
    if reader.is_null(header):
        return "<uninitialized AmLang object>"
    name = reader.text(reader.member(header, "name"))
    props = reader.member(val, "object_properties")
    fields = reader.member(props, "class_object_properties")
    payload = reader.member(reader.member(fields, "object_data"), "value")

    if name == "Am.Lang.String":
        holder = reader.cast(reader.member(payload, "custom_value"), "string_holder")
        size = reader.number(reader.member(holder, "length"))
        text = reader.text(reader.member(holder, "string_value"), min(MAX_BYTES, size))
        return json.dumps(text, ensure_ascii=False) + ("…" if size > MAX_BYTES else "")
    if name in BOXED:
        return reader.scalar(reader.member(payload, BOXED[name]))

    kind, _, argument = name.partition("_ta_")
    if depth < 2 and kind == "Am.Lang.Array":
        return array(reader, payload, "Array", argument, depth)
    if depth < 2 and kind == "Am.Collections.List":
        # List<T>.aml property order is size, capacity, items (the backing Array<T>).
        slots = reader.member(fields, "properties")
        size_value = reader.member(reader.member(reader.at(slots, 0), "nullable_value"), "value")
        size = reader.number(reader.member(size_value, "int_value"))
        if size == 0:
            return f"List<{argument}>(0) []"
        items_value = reader.member(reader.member(reader.at(slots, 2), "nullable_value"), "value")
        backing = reader.member(items_value, "object_value")
        backing_props = reader.member(reader.member(backing, "object_properties"), "class_object_properties")
        backing_payload = reader.member(reader.member(backing_props, "object_data"), "value")
        return array(reader, backing_payload, "List", argument, depth, size)

    # Exception subclasses inherit message in property slot zero.
    base = header
    for _ in range(32):
        if reader.is_null(base):
            break
        if reader.text(reader.member(base, "name")) == "Am.Lang.Exception" and depth < 2:
            message = reader.member(reader.at(reader.member(fields, "properties"), 0), "nullable_value")
            return f"{name}: {nullable(reader, message, depth + 1)}"
        base = reader.member(base, "base")
    refs = reader.number(reader.member(val, "reference_count"))
    return f"{name} (refs={refs})"


def array(reader, payload, kind, argument, depth, length=None):
    holder = reader.cast(reader.member(payload, "custom_value"), "array_holder")
    capacity = reader.number(reader.member(holder, "size"))
    length = capacity if length is None else length
    summary = f"{kind}<{argument}>({length})"
    ctype = reader.number(reader.member(holder, "ctype"))
    if not 0 <= ctype < len(ELEMENTS) or not 0 <= length <= capacity:
        return summary + " <unsupported layout>"
    if not length:
        return summary + " []"
    data = reader.cast(reader.member(holder, "array_data"), ELEMENTS[ctype])
    if reader.item_size(data) != reader.number(reader.member(holder, "item_size")):
        return summary + " <unsupported element size>"
    render = obj if ctype == 0 else nullable if ctype == 12 else None
    items = []
    for index in range(min(length, MAX_ITEMS)):
        item = reader.at(data, index)
        items.append(render(reader, item, depth + 1) if render else reader.scalar(item))
    if length > MAX_ITEMS:
        items.append("…")
    return summary + " [" + ", ".join(items) + "]"
