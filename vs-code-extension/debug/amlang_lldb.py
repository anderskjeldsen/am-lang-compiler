"""Import with LLDB's command script import (Python support required)."""
import os
import sys

import lldb

sys.path.insert(0, os.path.dirname(__file__))
try:
    import amlang_values as aml
finally:
    sys.path.pop(0)


class Reader:
    def __init__(self, target):
        self.target = target

    @staticmethod
    def checked(val):
        if not val.IsValid() or val.GetError().Fail():
            raise ValueError("unavailable")
        return val.GetNonSyntheticValue()

    def member(self, val, name):
        return self.checked(val.GetChildMemberWithName(name))

    def at(self, pointer, index):
        item = pointer.GetType().GetPointeeType()
        address = self.number(pointer) + index * item.GetByteSize()
        return self.checked(self.target.CreateValueFromAddress(
            f"[{index}]", lldb.SBAddress(address, self.target), item))

    def cast(self, pointer, item_type):
        if item_type.endswith(" *"):
            item = self.target.FindFirstType(item_type[:-2]).GetPointerType()
        else:
            item = self.target.FindFirstType(item_type)
        return self.checked(pointer.Cast(item.GetPointerType()))

    @staticmethod
    def item_size(pointer):
        return pointer.GetType().GetPointeeType().GetByteSize()

    def text(self, pointer, length=None):
        if length == 0:
            return ""
        address = lldb.SBAddress(self.number(pointer), self.target)
        error = lldb.SBError()
        if length is None:
            text = self.target.GetProcess().ReadCStringFromMemory(
                self.number(pointer), aml.MAX_BYTES, error)
        else:
            text = self.target.ReadMemory(address, length, error)
        if error.Fail():
            raise ValueError(error.GetCString())
        return text.decode("utf-8", "replace") if isinstance(text, bytes) else text

    def scalar(self, val):
        kind = val.GetType().GetCanonicalType().GetBasicType()
        if kind == lldb.eBasicTypeBool:
            return "true" if self.number(val) else "false"
        if kind in (lldb.eBasicTypeFloat, lldb.eBasicTypeDouble):
            return val.GetValue()
        if kind in (lldb.eBasicTypeSignedChar, lldb.eBasicTypeShort,
                    lldb.eBasicTypeInt, lldb.eBasicTypeLong, lldb.eBasicTypeLongLong):
            return str(val.GetValueAsSigned())
        return str(self.number(val))

    @staticmethod
    def number(val):
        error = lldb.SBError()
        number = val.GetValueAsUnsigned(error, 0)
        if error.Fail():
            raise ValueError(error.GetCString())
        return number

    def is_null(self, val):
        return val.GetType().IsPointerType() and self.number(val) == 0


def summarize(val, render):
    try:
        reader = Reader(val.GetTarget())
        return render(reader, reader.checked(val))
    except (ValueError, TypeError, OverflowError):
        return "<AmLang value unavailable>"


def object_summary(val, _):
    return summarize(val, aml.obj)


def nullable_summary(val, _):
    return summarize(val, aml.nullable)


def locals_command(debugger, command, exe_ctx, result, _):
    frame = exe_ctx.GetFrame()
    if not frame.IsValid():
        result.SetError("Select a stopped AmLang frame.")
        return
    for val in frame.GetVariables(True, True, False, True):
        name = val.GetName()
        if name and not name.startswith(aml.HIDDEN):
            display = val.GetSummary() or val.GetValue() or "<unavailable>"
            result.AppendMessage(f"{aml.local_name(name)} = {display}")


def __lldb_init_module(debugger, _):
    debugger.HandleCommand(
        f"type summary add -w amlang -F {__name__}.object_summary -x '^(_?aobject)( \\*)?$'")
    debugger.HandleCommand(
        f"type summary add -w amlang -F {__name__}.nullable_summary -x '^_?nullable_value$'")
    debugger.HandleCommand("type category enable amlang")
    debugger.HandleCommand(f"command script add -f {__name__}.locals_command amlang-locals")
