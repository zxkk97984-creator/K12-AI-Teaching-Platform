"""Deterministic context assembly (V4).

The layer owns three things and nothing else:

* the **canonical measurement** used to compare a request against the local
  agent's byte limit and the model window (``serialization``/``estimate``);
* the **budget** that decides how much of each source may enter one request
  (``budget``);
* the **renderer** that assembles ``student_input`` with the current student
  message reserved first (``render``).

It never reads the database here; providers live in ``sources`` and the
orchestration lives in ``builder`` so every rule stays unit-testable.
"""
