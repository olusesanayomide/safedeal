# Development Notes

- atomic RPC
  RPC stands for remote procedure call. in this project its a simple postgresql fucntion the application calls.
    Atomic: means all or nothing

A database transaction is a grouple of individual action bundled together, either every action succeeds or they all don't.

ACID principle is followed to maked a database transaction trustworthy
Atomicity: All or nohting
Consistency: The bundle adheres to defined rules
Isolation: Two transaction don't overlap, and corrupt data
Durability:The data persists regardless of the systems state

Enums: which stand s for enumeration. Its a special data type which defines a fixed list of name constants. they could act as a strict list of multiple options.

Row level security RLS: adds a filtering layer on each row, so queries are only permitted when they match a filter

## Partial unique index

    so a a partial unique index allows for a focused non duplicated entry within a table, rather than applying to an entire table, its applied to specific rows , where a condition is met.

## Policies in databases

 Policies deinfe what the permissions or what is accessible within a table that has ROW LEVEL SECURITY APPLIED.

## Functions in sql

 functions in sql are similar ot a rgular function , it is a resuable block of code, which takes and input and returns a vlaue. this easily produces a database transaction , withing the database, when the function is called.

## Discriminated Union

This is a special typscript feature that allows a types to be of either on but still has a common property that tells typscript what current type it holds 
