"""Source this helper from GDB (Python support required)."""
import os
import sys

import gdb
import gdb.printing

sys.path.insert(0, os.path.dirname(__file__))
try:
    import amlang_values as aml
finally:
    sys.path.pop(0)


class Reader:
    @staticmethod
    def member(val, name):
        return val[name]

    @staticmethod
    def at(pointer, index):
        return pointer[index]

    @staticmethod
    def cast(pointer, item_type):
        if item_type.endswith(" *"):
            return pointer.cast(gdb.lookup_type(item_type[:-2]).pointer().pointer())
        return pointer.cast(gdb.lookup_type(item_type).pointer())

    @staticmethod
    def item_size(pointer):
        return pointer.type.target().sizeof

    @staticmethod
    def text(pointer, length=None):
        if length is None:
            data = bytearray()
            for index in range(aml.MAX_BYTES):
                char = int(pointer[index]) & 0xff
                if not char:
                    break
                data.append(char)
            return data.decode("utf-8", "replace")
        return pointer.string(encoding="utf-8", errors="replace", length=length) if length else ""

    @staticmethod
    def scalar(val):
        kind = val.type.strip_typedefs().code
        if kind == gdb.TYPE_CODE_BOOL:
            return "true" if int(val) else "false"
        if kind == gdb.TYPE_CODE_FLT:
            return str(float(val))
        return str(int(val))

    number = staticmethod(int)

    @staticmethod
    def is_null(val):
        return val.type.strip_typedefs().code == gdb.TYPE_CODE_PTR and int(val) == 0


class Summary:
    def __init__(self, val, render):
        self.val = val
        self.render = render

    def to_string(self):
        try:
            return self.render(Reader(), self.val)
        except (gdb.error, ValueError, TypeError):
            return "<AmLang value unavailable>"


def lookup(val):
    kind = val.type.strip_typedefs()
    if kind.code == gdb.TYPE_CODE_PTR:
        if kind.target().strip_typedefs().tag == "_aobject":
            return Summary(val, aml.obj)
    if kind.tag == "_nullable_value":
        return Summary(val, aml.nullable)
    if kind.tag == "_aobject":
        return Summary(val, aml.obj)
    return None


lookup.name = "amlang"
lookup.enabled = True
gdb.printing.register_pretty_printer(None, lookup, replace=True)


class Locals(gdb.Command):
    def __init__(self):
        super().__init__("amlang-locals", gdb.COMMAND_DATA)

    def invoke(self, argument, from_tty):
        frame = gdb.selected_frame()
        block = frame.block()
        seen = set()
        while block and not (block.is_static or block.is_global):
            for symbol in block:
                name = symbol.name
                if name in seen or name.startswith(aml.HIDDEN) or not (symbol.is_variable or symbol.is_argument):
                    continue
                seen.add(name)
                try:
                    val = symbol.value(frame)
                    display = lookup(val)
                    text = display.to_string() if display else str(val)
                except gdb.error:
                    text = "<unavailable>"
                gdb.write(f"{aml.local_name(name)} = {text}\n")
            block = block.superblock


Locals()
