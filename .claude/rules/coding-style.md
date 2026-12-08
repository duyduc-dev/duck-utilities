---
paths:
  - "duckutils-be/**"
  - "duckutils-agent/**"
---

# Coding rules: backend and agent

## 1. Easy to read comes first

Choose the code a person can understand fastest, over the shortest or cleverest one.

## 2. Do not split out what is used in one place

A method, class or block used in only one place stays where it is used. Do not extract it just
to make a function shorter or to lower a complexity score.

Make it readable in place instead:

- put a blank line around each block, so the steps are visible;
- add a short comment above a block when its purpose is not obvious;
- use clear variable names, and name a long condition with a variable.

Extract only when the code is used in two or more places.

```python
# No: a helper with one caller
def total(order):
    return _subtotal(order) + _shipping(order)

# Yes: one function, steps separated
def total(order):
    # price of the items
    subtotal = sum(item.price * item.quantity for item in order.items)

    # shipping is free for large orders
    is_large_order = subtotal >= 100
    shipping = 0 if is_large_order else 5

    return subtotal + shipping
```

## 3. One field per line in objects

Write an object (a dict, map or builder) with each key and value on its own line. Do not group
several fields on one line, even if they would fit. In Python, put a comma after the last field,
so the formatter keeps the lines apart.

```python
# No
user = {"id": 1, "name": "Duck", "active": True}

# Yes
user = {
    "id": 1,
    "name": "Duck",
    "active": True,
}
```

## 4. Long parameter lists: one parameter per line

When a function or method has more than 3 parameters and its declaration is longer than 80
characters on one line, write each parameter on its own line. `self` and `cls` do not count.
The same goes for a call with more than 3 arguments that is longer than 80 characters: one
argument per line.

```python
def translate(
    text: str,
    source_language: str,
    target_language: str,
    context: str = "",
) -> str:
```

```java
public String translate(
        String text,
        String sourceLanguage,
        String targetLanguage,
        String context
) {
```

In Python, put a comma after the last parameter or argument, so the formatter keeps the lines apart.

## Exceptions to rule 2

What a framework or the project layout requires is not affected, such as API handlers,
interface implementations, or one file per agent node (`docs/agent-structure.md`).
