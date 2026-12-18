/* Use the generated headers so the fixture shares the compiler's actual ABI. */
#include <libc/core.h>

static aclass string_type = { .name = "Am.Lang.String" };
static aclass array_type = { .name = "Am.Lang.Array_ta_Am.Lang.Int" };
static aclass object_array_type = { .name = "Am.Lang.Array_ta_Am.Lang.String" };
static aclass any_array_type = { .name = "Am.Lang.Array_ta_Am.Lang.Any" };
static aclass list_type = { .name = "Am.Collections.List_ta_Am.Lang.Int" };
static aclass int_class = { .name = "Am.Lang.Int" };
static aclass long_class = { .name = "Am.Lang.Long" };
static aclass bool_class = { .name = "Am.Lang.Bool" };
static aclass double_class = { .name = "Am.Lang.Double" };
static aclass exception_class = { .name = "Am.Lang.Exception" };
static aclass derived_exception = { .name = "Demo.Error", .base = &exception_class };

#define PAYLOAD(field, data) .object_properties.class_object_properties.object_data.value.field = data
#define PROPERTIES(slots) .object_properties.class_object_properties.properties = slots

static string_holder string_data = { .length = 7, .string_value = "hé\0llo" };
aobject word_object = { .class_ptr = &string_type, PAYLOAD(custom_value, &string_data) };
aobject boxed_int = { .class_ptr = &int_class, PAYLOAD(int_value, -42) };
aobject boxed_long = { .class_ptr = &long_class, PAYLOAD(long_value, 9000000000LL) };
aobject boxed_bool = { .class_ptr = &bool_class, PAYLOAD(bool_value, true) };
aobject boxed_double = { .class_ptr = &double_class, PAYLOAD(double_value, 4.25) };
nullable_value optional = { .flags = PRIMITIVE_INT | PRIMITIVE_NULLABLE, .value.int_value = -7 };
nullable_value missing = { .flags = PRIMITIVE_INT | PRIMITIVE_NULLABLE | PRIMITIVE_NULL };
nullable_value wrapped = { .value.object_value = &word_object };
nullable_value tagged = { .flags = (13 << 8) | PRIMITIVE_INT, .value.int_value = 3 };

static int elements[20] = { 42, -9, 100, [19] = 91 };
static array_holder array_data = { .size = 20, .ctype = int_type,
    .item_size = sizeof(int), .array_data = (char *)elements };
aobject large_array = { .class_ptr = &array_type, PAYLOAD(custom_value, &array_data) };

static aobject *strings[] = { &word_object, NULL };
static array_holder strings_data = { .size = 2, .ctype = object_type,
    .item_size = sizeof(aobject *), .array_data = (char *)strings };
aobject strings_array = { .class_ptr = &object_array_type, PAYLOAD(custom_value, &strings_data) };

static nullable_value any_elements[] = {
    { .flags = PRIMITIVE_LONG, .value.long_value = -9 },
    { .flags = PRIMITIVE_NULL },
    { .value.object_value = &word_object }
};
static array_holder any_data = { .size = 3, .ctype = any_type,
    .item_size = sizeof(nullable_value), .array_data = (char *)any_elements };
aobject any_array = { .class_ptr = &any_array_type, PAYLOAD(custom_value, &any_data) };

static property list_slots[] = {
    { .nullable_value.value.int_value = 2 },
    { .nullable_value.value.int_value = 20 },
    { .nullable_value.value.object_value = &large_array }
};
aobject list_object = { .class_ptr = &list_type, PROPERTIES(list_slots) };

static property exception_slots[] = { { .nullable_value.value.object_value = &word_object } };
aobject error_object = { .class_ptr = &derived_exception, PROPERTIES(exception_slots) };

int main(void) {
    nullable_value var_total = optional;
    aobject *var_names = &list_object;
    int __var12 = 1, __res37 = 2, __fun_ptr9 = 3;
    int __direct_res12 = 4, prop___var84_word = 5, __returning = 6;
    return var_total.value.int_value + var_names->reference_count /* break here */
        + __var12 + __res37 + __fun_ptr9 + __direct_res12 + prop___var84_word + __returning;
}
