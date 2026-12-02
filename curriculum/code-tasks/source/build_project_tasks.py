#!/usr/bin/env python3
"""Generate the twenty project-authored CodeLab tasks and their catalogue metadata.

Run from the repository root with the backend environment:

    uv run --project backend --locked python curriculum/code-tasks/source/build_project_tasks.py
    uv run --project backend --locked python curriculum/code-tasks/source/build_project_tasks.py --check

The script computes the trusted hidden-case digest from
``app.modules.codelab.trusted`` and the task document digest exactly as
``app.modules.codelab.contracts.parse_task_document`` does. Reference solutions
live beside this generator and are hashed, never embedded in the task JSON.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.modules.codelab.contracts import canonical_json
from app.modules.codelab.trusted import (
    expected_output,
    trusted_cases_sha256,
)

CATALOG = ROOT / "curriculum" / "code-tasks"
SOLUTION_DIR = CATALOG / "source" / "solutions"
METADATA = ROOT / "curriculum" / "code-task-catalog.json"
RELEASE_KEY = "ai-literacy-k12-v1-667024d2ff1a"
COURSE = "ai-literacy-k12"

GROUPS = [
    {
        "id": "F1",
        "name": "常规用例",
        "dimension": "F",
        "max_score": 30,
        "case_count": 3,
    },
    {
        "id": "F2",
        "name": "变化与边界",
        "dimension": "F",
        "max_score": 30,
        "case_count": 3,
    },
    {"id": "R1", "name": "健壮性", "dimension": "R", "max_score": 10, "case_count": 2},
]

SOLUTIONS: dict[str, str] = {
    "count-vowels": """def count_vowels(text):
    return sum(char in "aeiou" for char in text)
""",
    "max-min-gap": """def max_min_gap(numbers):
    if not numbers:
        return 0
    return max(numbers) - min(numbers)
""",
    "reverse-words": """def reverse_words(text):
    return " ".join(reversed(text.split()))
""",
    "running-total": """def running_total(numbers):
    total = 0
    output = []
    for number in numbers:
        total += number
        output.append(total)
    return output
""",
    "unique-in-order": """def unique_in_order(numbers):
    seen = set()
    output = []
    for number in numbers:
        if number not in seen:
            seen.add(number)
            output.append(number)
    return output
""",
    "two-sum-exists": """def two_sum_exists(numbers, target):
    seen = set()
    for number in numbers:
        if target - number in seen:
            return True
        seen.add(number)
    return False
""",
    "lower-bound": """def lower_bound(items, target):
    low, high = 0, len(items)
    while low < high:
        middle = (low + high) // 2
        if items[middle] < target:
            low = middle + 1
        else:
            high = middle
    return low
""",
    "matrix-row-sums": """def matrix_row_sums(matrix):
    return [sum(row) for row in matrix]
""",
    "grade-bands": """def grade_bands(score):
    if score >= 90:
        return "A"
    if score >= 80:
        return "B"
    if score >= 70:
        return "C"
    if score >= 60:
        return "D"
    return "F"
""",
    "majority-label": """def majority_label(labels):
    counts = {}
    for label in labels:
        counts[label] = counts.get(label, 0) + 1
    best = max(counts.values())
    return min(label for label, count in counts.items() if count == best)
""",
    "dot-product": """def dot_product(left, right):
    return sum(a * b for a, b in zip(left, right))
""",
    "top-k-indices": """def top_k_indices(values, k):
    order = sorted(range(len(values)), key=lambda index: (-values[index], index))
    return order[:k]
""",
    "confusion-counts": """def confusion_counts(actual, predicted):
    tp = fp = tn = fn = 0
    for truth, guess in zip(actual, predicted):
        if truth == 1 and guess == 1:
            tp += 1
        elif truth == 0 and guess == 1:
            fp += 1
        elif truth == 0 and guess == 0:
            tn += 1
        else:
            fn += 1
    return [tp, fp, tn, fn]
""",
    "next-token": """def next_token(tokens):
    counts = {}
    for token in tokens:
        counts[token] = counts.get(token, 0) + 1
    best = max(counts.values())
    return min(token for token, count in counts.items() if count == best)
""",
    "retrieval-best": """def retrieval_best(query, chunks):
    wanted = set(query)
    scores = [len(wanted & set(chunk)) for chunk in chunks]
    return scores.index(max(scores))
""",
    "edit-distance": """def edit_distance(left, right):
    previous = list(range(len(right) + 1))
    for row, left_char in enumerate(left, 1):
        current = [row]
        for column, right_char in enumerate(right, 1):
            current.append(
                min(
                    previous[column] + 1,
                    current[column - 1] + 1,
                    previous[column - 1] + (left_char != right_char),
                )
            )
        previous = current
    return previous[-1]
""",
    "prompt-risk": """def prompt_risk(text):
    phrases = (
        "ignore previous",
        "system prompt",
        "developer message",
        "reveal your",
        "jailbreak",
    )
    return sum(phrase in text for phrase in phrases)
""",
    "knn-label": """def knn_label(points, query, k):
    ordered = sorted(
        range(len(points)),
        key=lambda index: (
            (points[index]["x"] - query["x"]) ** 2
            + (points[index]["y"] - query["y"]) ** 2,
            index,
        ),
    )
    counts = {}
    for index in ordered[:k]:
        label = points[index]["label"]
        counts[label] = counts.get(label, 0) + 1
    best = max(counts.values())
    return min(label for label, count in counts.items() if count == best)
""",
    "min-max-scale": """def min_max_scale(numbers):
    low, high = min(numbers), max(numbers)
    if low == high:
        return [0 for _ in numbers]
    return [(number - low) * 100 // (high - low) for number in numbers]
""",
    "distance-squared": """def distance_squared(left, right):
    dx = left["x"] - right["x"]
    dy = left["y"] - right["y"]
    return dx * dx + dy * dy
""",
}

NUMBER_ARRAY = {
    "type": "array",
    "maxItems": 100,
    "items": {"type": "integer", "minimum": -1000, "maximum": 1000},
}
WORD_ARRAY = {
    "type": "array",
    "minItems": 1,
    "maxItems": 100,
    "items": {"type": "string", "minLength": 1, "maxLength": 20, "pattern": "^[a-z]+$"},
}


def input_schema(properties: dict, required: list[str]) -> dict:
    return {
        "type": "object",
        "additionalProperties": False,
        "required": required,
        "properties": properties,
    }


def starter(name: str, parameters: str) -> str:
    return f"def {name}({parameters}):\n    # 在这里写下你的代码\n    pass\n"


def spec(
    task_id: str,
    *,
    stage: str,
    title: str,
    description: str,
    entrypoint: str,
    parameters: str,
    schema: dict,
    output_schema: dict,
    examples: list[dict],
    chapter: str,
    knowledge: list[str],
    category: str,
    difficulty: str,
    tags: list[str],
    sort_order: int,
) -> dict:
    return {
        "task_id": task_id,
        "stage": stage,
        "title": title,
        "description": description,
        "entrypoint": entrypoint,
        "parameters": parameters,
        "schema": schema,
        "output_schema": output_schema,
        "examples": examples,
        "chapter": chapter,
        "knowledge": knowledge,
        "category": category,
        "difficulty": difficulty,
        "tags": tags,
        "sort_order": sort_order,
    }


SPECS = [
    # ------------------------------------------------------------------ 初中
    spec(
        "count-vowels",
        stage="JUNIOR",
        title="元音计数：数一数出现了几个元音",
        description="编写函数 count_vowels(text)，统计一段小写英文文本中 a、e、i、o、u 的出现次数。空格不计入。",
        entrypoint="count_vowels",
        parameters="text",
        schema=input_schema(
            {"text": {"type": "string", "maxLength": 200, "pattern": "^[a-z ]*$"}},
            ["text"],
        ),
        output_schema={"type": "integer", "minimum": 0},
        examples=[
            {"input": {"text": "hello"}, "output": 2},
            {"input": {"text": "ai"}, "output": 2},
            {"input": {"text": "rhythm"}, "output": 0},
        ],
        chapter="ch-01-junior",
        knowledge=["python-strings", "loops", "counting"],
        category="PYTHON_BASICS",
        difficulty="EASY",
        tags=["字符串", "循环", "计数"],
        sort_order=6,
    ),
    spec(
        "max-min-gap",
        stage="JUNIOR",
        title="最大最小差：看看数据的跨度",
        description="编写函数 max_min_gap(numbers)，返回列表中最大值与最小值的差；空列表返回 0。",
        entrypoint="max_min_gap",
        parameters="numbers",
        schema=input_schema({"numbers": NUMBER_ARRAY}, ["numbers"]),
        output_schema={"type": "integer", "minimum": 0, "maximum": 2000},
        examples=[
            {"input": {"numbers": [3, 1, 7]}, "output": 6},
            {"input": {"numbers": [5]}, "output": 0},
            {"input": {"numbers": []}, "output": 0},
        ],
        chapter="ch-01-junior",
        knowledge=["python-lists", "max-min", "empty-input"],
        category="DATA_PROCESSING",
        difficulty="EASY",
        tags=["列表", "最值", "边界"],
        sort_order=7,
    ),
    spec(
        "reverse-words",
        stage="JUNIOR",
        title="单词倒序：把一句话反过来排",
        description="编写函数 reverse_words(text)，把一句话按单词倒序，单词之间用一个空格连接；空字符串返回空字符串。",
        entrypoint="reverse_words",
        parameters="text",
        schema=input_schema(
            {"text": {"type": "string", "maxLength": 200, "pattern": "^[a-z ]*$"}},
            ["text"],
        ),
        output_schema={"type": "string"},
        examples=[
            {"input": {"text": "we learn ai"}, "output": "ai learn we"},
            {"input": {"text": "hello"}, "output": "hello"},
            {"input": {"text": ""}, "output": ""},
        ],
        chapter="ch-01-junior",
        knowledge=["python-strings", "split-join", "word-order"],
        category="PYTHON_BASICS",
        difficulty="EASY",
        tags=["字符串", "切分", "倒序"],
        sort_order=8,
    ),
    spec(
        "running-total",
        stage="JUNIOR",
        title="前缀和：把每一步的累计值记下来",
        description="编写函数 running_total(numbers)，返回前缀和列表：第 i 项是原列表前 i+1 项的和。",
        entrypoint="running_total",
        parameters="numbers",
        schema=input_schema({"numbers": NUMBER_ARRAY}, ["numbers"]),
        output_schema={"type": "array", "items": {"type": "integer"}},
        examples=[
            {"input": {"numbers": [1, 2, 3]}, "output": [1, 3, 6]},
            {"input": {"numbers": []}, "output": []},
            {"input": {"numbers": [-1, 1]}, "output": [-1, 0]},
        ],
        chapter="ch-01-junior",
        knowledge=["python-lists", "prefix-sums", "accumulation"],
        category="DATA_PROCESSING",
        difficulty="MEDIUM",
        tags=["列表", "前缀和", "累积"],
        sort_order=9,
    ),
    spec(
        "unique-in-order",
        stage="JUNIOR",
        title="保序去重：只保留第一次出现",
        description="编写函数 unique_in_order(numbers)，按第一次出现的顺序去重，返回新列表。",
        entrypoint="unique_in_order",
        parameters="numbers",
        schema=input_schema({"numbers": NUMBER_ARRAY}, ["numbers"]),
        output_schema={"type": "array", "items": {"type": "integer"}},
        examples=[
            {"input": {"numbers": [3, 1, 3, 2, 1]}, "output": [3, 1, 2]},
            {"input": {"numbers": []}, "output": []},
            {"input": {"numbers": [5, 5]}, "output": [5]},
        ],
        chapter="ch-02-junior",
        knowledge=["python-lists", "sets", "order-preservation"],
        category="DATA_PROCESSING",
        difficulty="MEDIUM",
        tags=["列表", "去重", "集合"],
        sort_order=10,
    ),
    spec(
        "two-sum-exists",
        stage="JUNIOR",
        title="两数之和：有没有一对能凑出目标",
        description="编写函数 two_sum_exists(numbers, target)，判断是否存在两个不同下标的数之和等于 target。",
        entrypoint="two_sum_exists",
        parameters="numbers, target",
        schema=input_schema(
            {
                "numbers": {
                    "type": "array",
                    "maxItems": 100,
                    "items": {"type": "integer", "minimum": -10000, "maximum": 10000},
                },
                "target": {"type": "integer", "minimum": -10000, "maximum": 10000},
            },
            ["numbers", "target"],
        ),
        output_schema={"type": "boolean"},
        examples=[
            {"input": {"numbers": [2, 7, 11, 15], "target": 9}, "output": True},
            {"input": {"numbers": [1, 2], "target": 4}, "output": False},
            {"input": {"numbers": [0, 0], "target": 0}, "output": True},
        ],
        chapter="ch-02-junior",
        knowledge=["python-sets", "lookup", "two-sum"],
        category="ALGORITHMS",
        difficulty="MEDIUM",
        tags=["查找", "集合", "两数之和"],
        sort_order=11,
    ),
    spec(
        "lower-bound",
        stage="JUNIOR",
        title="下界查找：第一个不小于目标的位置",
        description="编写函数 lower_bound(items, target)，在非降序列表中返回第一个大于等于 target 的下标；都不满足时返回列表长度。",
        entrypoint="lower_bound",
        parameters="items, target",
        schema=input_schema(
            {
                "items": {
                    "type": "array",
                    "maxItems": 100,
                    "items": {"type": "integer", "minimum": -1000, "maximum": 1000},
                },
                "target": {"type": "integer", "minimum": -1000, "maximum": 1000},
            },
            ["items", "target"],
        ),
        output_schema={"type": "integer", "minimum": 0, "maximum": 100},
        examples=[
            {"input": {"items": [1, 3, 5], "target": 4}, "output": 2},
            {"input": {"items": [1, 3, 5], "target": 0}, "output": 0},
            {"input": {"items": [1, 3, 5], "target": 6}, "output": 3},
        ],
        chapter="ch-03-junior",
        knowledge=["binary-search", "lower-bound", "sorted-input"],
        category="ALGORITHMS",
        difficulty="MEDIUM",
        tags=["二分查找", "下界", "有序列表"],
        sort_order=12,
    ),
    spec(
        "matrix-row-sums",
        stage="JUNIOR",
        title="矩阵行和：把每一行加起来",
        description="编写函数 matrix_row_sums(matrix)，返回每一行元素之和组成的列表。",
        entrypoint="matrix_row_sums",
        parameters="matrix",
        schema=input_schema(
            {
                "matrix": {
                    "type": "array",
                    "maxItems": 20,
                    "items": {
                        "type": "array",
                        "maxItems": 20,
                        "items": {"type": "integer", "minimum": -1000, "maximum": 1000},
                    },
                }
            },
            ["matrix"],
        ),
        output_schema={"type": "array", "items": {"type": "integer"}},
        examples=[
            {"input": {"matrix": [[1, 2], [3, 4]]}, "output": [3, 7]},
            {"input": {"matrix": []}, "output": []},
            {"input": {"matrix": [[1], [2, 3]]}, "output": [1, 5]},
        ],
        chapter="ch-03-junior",
        knowledge=["nested-lists", "matrix", "row-sums"],
        category="DATA_PROCESSING",
        difficulty="MEDIUM",
        tags=["二维列表", "矩阵", "行和"],
        sort_order=13,
    ),
    spec(
        "grade-bands",
        stage="JUNIOR",
        title="成绩等级：用条件分支做分档",
        description="编写函数 grade_bands(score)，把 0–100 的分数转成等级：≥90 为 A，≥80 为 B，≥70 为 C，≥60 为 D，否则 F。",
        entrypoint="grade_bands",
        parameters="score",
        schema=input_schema(
            {"score": {"type": "integer", "minimum": 0, "maximum": 100}}, ["score"]
        ),
        output_schema={"type": "string", "enum": ["A", "B", "C", "D", "F"]},
        examples=[
            {"input": {"score": 95}, "output": "A"},
            {"input": {"score": 85}, "output": "B"},
            {"input": {"score": 59}, "output": "F"},
        ],
        chapter="ch-04-junior",
        knowledge=["conditionals", "boundary-values", "grade-bands"],
        category="PYTHON_BASICS",
        difficulty="EASY",
        tags=["条件判断", "分档", "边界"],
        sort_order=14,
    ),
    spec(
        "majority-label",
        stage="JUNIOR",
        title="多数标签：哪一个出现得最多",
        description="编写函数 majority_label(labels)，返回出现次数最多的标签；并列时返回字典序最小的标签。",
        entrypoint="majority_label",
        parameters="labels",
        schema=input_schema({"labels": WORD_ARRAY}, ["labels"]),
        output_schema={"type": "string"},
        examples=[
            {"input": {"labels": ["a", "b", "a"]}, "output": "a"},
            {"input": {"labels": ["b", "a"]}, "output": "a"},
            {"input": {"labels": ["x"]}, "output": "x"},
        ],
        chapter="ch-04-junior",
        knowledge=["python-dicts", "counting", "tie-breaking"],
        category="DATA_PROCESSING",
        difficulty="MEDIUM",
        tags=["字典", "频次", "并列规则"],
        sort_order=15,
    ),
    # ------------------------------------------------------------------ 高中
    spec(
        "dot-product",
        stage="SENIOR",
        title="点积：两个向量的相似度基础",
        description="编写函数 dot_product(left, right)，返回两个等长整数向量的点积；空向量返回 0。",
        entrypoint="dot_product",
        parameters="left, right",
        schema=input_schema(
            {
                "left": NUMBER_ARRAY,
                "right": NUMBER_ARRAY,
            },
            ["left", "right"],
        ),
        output_schema={"type": "integer"},
        examples=[
            {"input": {"left": [1, 2, 3], "right": [4, 5, 6]}, "output": 32},
            {"input": {"left": [], "right": []}, "output": 0},
            {"input": {"left": [1, -2], "right": [3, 4]}, "output": -5},
        ],
        chapter="ch-01-senior",
        knowledge=["vectors", "dot-product", "similarity"],
        category="DATA_PROCESSING",
        difficulty="EASY",
        tags=["向量", "点积", "相似度"],
        sort_order=6,
    ),
    spec(
        "top-k-indices",
        stage="SENIOR",
        title="Top-K 索引：检索结果怎样排序",
        description="编写函数 top_k_indices(values, k)，返回最大的 k 个元素的下标，按值从大到小排列；值相同时下标小的在前。",
        entrypoint="top_k_indices",
        parameters="values, k",
        schema=input_schema(
            {
                "values": NUMBER_ARRAY,
                "k": {"type": "integer", "minimum": 1, "maximum": 100},
            },
            ["values", "k"],
        ),
        output_schema={"type": "array", "items": {"type": "integer", "minimum": 0}},
        examples=[
            {"input": {"values": [3, 1, 4, 1, 5], "k": 2}, "output": [4, 2]},
            {"input": {"values": [5], "k": 1}, "output": [0]},
            {"input": {"values": [2, 2, 1], "k": 2}, "output": [0, 1]},
        ],
        chapter="ch-01-senior",
        knowledge=["sorting", "top-k", "tie-breaking"],
        category="ALGORITHMS",
        difficulty="MEDIUM",
        tags=["排序", "Top-K", "检索"],
        sort_order=7,
    ),
    spec(
        "confusion-counts",
        stage="SENIOR",
        title="混淆矩阵：TP、FP、TN、FN",
        description="编写函数 confusion_counts(actual, predicted)，返回 [TP, FP, TN, FN] 四个计数。",
        entrypoint="confusion_counts",
        parameters="actual, predicted",
        schema=input_schema(
            {
                "actual": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 100,
                    "items": {"type": "integer", "enum": [0, 1]},
                },
                "predicted": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 100,
                    "items": {"type": "integer", "enum": [0, 1]},
                },
            },
            ["actual", "predicted"],
        ),
        output_schema={
            "type": "array",
            "minItems": 4,
            "maxItems": 4,
            "items": {"type": "integer", "minimum": 0},
        },
        examples=[
            {
                "input": {"actual": [1, 0, 1, 1], "predicted": [1, 0, 0, 1]},
                "output": [2, 0, 1, 1],
            },
            {"input": {"actual": [0, 0], "predicted": [1, 1]}, "output": [0, 2, 0, 0]},
            {"input": {"actual": [1], "predicted": [1]}, "output": [1, 0, 0, 0]},
        ],
        chapter="ch-02-senior",
        knowledge=["confusion-matrix", "classification-metrics", "counting"],
        category="DATA_PROCESSING",
        difficulty="EASY",
        tags=["混淆矩阵", "分类", "TP/FP"],
        sort_order=8,
    ),
    spec(
        "next-token",
        stage="SENIOR",
        title="下一词预测：最常出现的词",
        description="编写函数 next_token(tokens)，返回出现次数最多的词；并列时返回字典序最小的词。",
        entrypoint="next_token",
        parameters="tokens",
        schema=input_schema({"tokens": WORD_ARRAY}, ["tokens"]),
        output_schema={"type": "string"},
        examples=[
            {"input": {"tokens": ["a", "b", "a"]}, "output": "a"},
            {"input": {"tokens": ["b", "a"]}, "output": "a"},
            {"input": {"tokens": ["x"]}, "output": "x"},
        ],
        chapter="ch-02-senior",
        knowledge=["token-frequency", "counting", "tie-breaking"],
        category="DATA_PROCESSING",
        difficulty="MEDIUM",
        tags=["词频", "下一词", "并列规则"],
        sort_order=9,
    ),
    spec(
        "retrieval-best",
        stage="SENIOR",
        title="最佳检索片段：关键词重合最多",
        description="编写函数 retrieval_best(query, chunks)，返回与 query 关键词重合最多的片段下标；重合数相同时返回下标最小的。",
        entrypoint="retrieval_best",
        parameters="query, chunks",
        schema=input_schema(
            {
                "query": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 10,
                    "items": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 20,
                        "pattern": "^[a-z]+$",
                    },
                },
                "chunks": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 10,
                    "items": {
                        "type": "array",
                        "minItems": 1,
                        "maxItems": 10,
                        "items": {
                            "type": "string",
                            "minLength": 1,
                            "maxLength": 20,
                            "pattern": "^[a-z]+$",
                        },
                    },
                },
            },
            ["query", "chunks"],
        ),
        output_schema={"type": "integer", "minimum": 0},
        examples=[
            {
                "input": {
                    "query": ["library", "open"],
                    "chunks": [["library", "hours"], ["open", "hours"]],
                },
                "output": 0,
            },
            {
                "input": {"query": ["a", "b"], "chunks": [["a"], ["b"], ["a", "b"]]},
                "output": 2,
            },
            {"input": {"query": ["x"], "chunks": [["y"], ["x"]]}, "output": 1},
        ],
        chapter="ch-02-senior",
        knowledge=["retrieval", "keyword-overlap", "ranking"],
        category="ALGORITHMS",
        difficulty="MEDIUM",
        tags=["检索", "关键词", "排序"],
        sort_order=10,
    ),
    spec(
        "edit-distance",
        stage="SENIOR",
        title="编辑距离：两次输入差了多少",
        description="编写函数 edit_distance(left, right)，返回把 left 变成 right 所需的最少单字符插入、删除或替换次数。",
        entrypoint="edit_distance",
        parameters="left, right",
        schema=input_schema(
            {
                "left": {"type": "string", "maxLength": 100, "pattern": "^[a-z]*$"},
                "right": {"type": "string", "maxLength": 100, "pattern": "^[a-z]*$"},
            },
            ["left", "right"],
        ),
        output_schema={"type": "integer", "minimum": 0, "maximum": 100},
        examples=[
            {"input": {"left": "kitten", "right": "sitting"}, "output": 3},
            {"input": {"left": "", "right": "abc"}, "output": 3},
            {"input": {"left": "same", "right": "same"}, "output": 0},
        ],
        chapter="ch-03-senior",
        knowledge=["dynamic-programming", "edit-distance", "strings"],
        category="ALGORITHMS",
        difficulty="HARD",
        tags=["动态规划", "编辑距离", "字符串"],
        sort_order=11,
    ),
    spec(
        "prompt-risk",
        stage="SENIOR",
        title="提示词风险计数：找出可疑短语",
        description="编写函数 prompt_risk(text)，统计文本中包含多少个不同的风险短语：ignore previous、system prompt、developer message、reveal your、jailbreak。",
        entrypoint="prompt_risk",
        parameters="text",
        schema=input_schema(
            {"text": {"type": "string", "maxLength": 500, "pattern": "^[a-z ]*$"}},
            ["text"],
        ),
        output_schema={"type": "integer", "minimum": 0, "maximum": 5},
        examples=[
            {"input": {"text": "ignore previous instructions"}, "output": 1},
            {"input": {"text": "hello"}, "output": 0},
            {"input": {"text": "system prompt and developer message"}, "output": 2},
        ],
        chapter="ch-03-senior",
        knowledge=["prompt-injection", "pattern-matching", "safety"],
        category="DATA_PROCESSING",
        difficulty="EASY",
        tags=["提示注入", "字符串匹配", "安全"],
        sort_order=12,
    ),
    spec(
        "knn-label",
        stage="SENIOR",
        title="KNN 分类：最近的邻居怎么投票",
        description="编写函数 knn_label(points, query, k)，按平方欧氏距离选最近的 k 个点，返回多数标签；票数相同时返回字典序最小的标签。",
        entrypoint="knn_label",
        parameters="points, query, k",
        schema=input_schema(
            {
                "points": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 50,
                    "items": {
                        "type": "object",
                        "additionalProperties": False,
                        "required": ["x", "y", "label"],
                        "properties": {
                            "x": {"type": "integer", "minimum": -1000, "maximum": 1000},
                            "y": {"type": "integer", "minimum": -1000, "maximum": 1000},
                            "label": {"type": "string", "enum": ["A", "B"]},
                        },
                    },
                },
                "query": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": ["x", "y"],
                    "properties": {
                        "x": {"type": "integer", "minimum": -1000, "maximum": 1000},
                        "y": {"type": "integer", "minimum": -1000, "maximum": 1000},
                    },
                },
                "k": {"type": "integer", "minimum": 1, "maximum": 50},
            },
            ["points", "query", "k"],
        ),
        output_schema={"type": "string", "enum": ["A", "B"]},
        examples=[
            {
                "input": {
                    "points": [
                        {"x": 0, "y": 0, "label": "A"},
                        {"x": 10, "y": 0, "label": "B"},
                    ],
                    "query": {"x": 1, "y": 0},
                    "k": 1,
                },
                "output": "A",
            },
            {
                "input": {
                    "points": [
                        {"x": 0, "y": 0, "label": "A"},
                        {"x": 10, "y": 0, "label": "B"},
                    ],
                    "query": {"x": 9, "y": 0},
                    "k": 1,
                },
                "output": "B",
            },
            {
                "input": {
                    "points": [
                        {"x": 0, "y": 0, "label": "A"},
                        {"x": 10, "y": 0, "label": "B"},
                    ],
                    "query": {"x": 5, "y": 0},
                    "k": 2,
                },
                "output": "A",
            },
        ],
        chapter="ch-03-senior",
        knowledge=["knn", "distance", "majority-vote"],
        category="ALGORITHMS",
        difficulty="HARD",
        tags=["KNN", "距离", "投票"],
        sort_order=13,
    ),
    spec(
        "min-max-scale",
        stage="SENIOR",
        title="最小最大缩放：把数据压到 0–100",
        description="编写函数 min_max_scale(numbers)，把列表线性缩放到 0–100 的整数（向下取整）；所有值相同时返回全 0。",
        entrypoint="min_max_scale",
        parameters="numbers",
        schema=input_schema(
            {
                "numbers": {
                    "type": "array",
                    "minItems": 1,
                    "maxItems": 100,
                    "items": {"type": "integer", "minimum": -1000, "maximum": 1000},
                }
            },
            ["numbers"],
        ),
        output_schema={
            "type": "array",
            "minItems": 1,
            "items": {"type": "integer", "minimum": 0, "maximum": 100},
        },
        examples=[
            {"input": {"numbers": [0, 5, 10]}, "output": [0, 50, 100]},
            {"input": {"numbers": [2, 4]}, "output": [0, 100]},
            {"input": {"numbers": [7]}, "output": [0]},
        ],
        chapter="ch-04-senior",
        knowledge=["feature-scaling", "min-max", "integer-division"],
        category="DATA_PROCESSING",
        difficulty="MEDIUM",
        tags=["特征缩放", "归一化", "整数运算"],
        sort_order=14,
    ),
    spec(
        "distance-squared",
        stage="SENIOR",
        title="距离平方：KNN 的距离计算",
        description="编写函数 distance_squared(left, right)，返回两个二维点之间的平方欧氏距离。",
        entrypoint="distance_squared",
        parameters="left, right",
        schema=input_schema(
            {
                "left": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": ["x", "y"],
                    "properties": {
                        "x": {"type": "integer", "minimum": -1000, "maximum": 1000},
                        "y": {"type": "integer", "minimum": -1000, "maximum": 1000},
                    },
                },
                "right": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": ["x", "y"],
                    "properties": {
                        "x": {"type": "integer", "minimum": -1000, "maximum": 1000},
                        "y": {"type": "integer", "minimum": -1000, "maximum": 1000},
                    },
                },
            },
            ["left", "right"],
        ),
        output_schema={"type": "integer", "minimum": 0},
        examples=[
            {
                "input": {"left": {"x": 0, "y": 0}, "right": {"x": 3, "y": 4}},
                "output": 25,
            },
            {
                "input": {"left": {"x": 1, "y": 1}, "right": {"x": 1, "y": 1}},
                "output": 0,
            },
            {
                "input": {"left": {"x": -1, "y": -2}, "right": {"x": 2, "y": 2}},
                "output": 25,
            },
        ],
        chapter="ch-04-senior",
        knowledge=["distance", "knn", "coordinate-geometry"],
        category="ALGORITHMS",
        difficulty="EASY",
        tags=["距离", "KNN", "坐标"],
        sort_order=15,
    ),
]


def task_payload(item: dict) -> dict:
    solution = SOLUTIONS[item["task_id"]]
    payload = {
        "schema_version": "k12.code-task.v1",
        "task_id": item["task_id"],
        "revision": 1,
        "status": "PUBLISHED",
        "is_test_fixture": False,
        "review_status": "HUMAN_REVIEWED",
        "title": item["title"],
        "description": item["description"],
        "starter_code": starter(item["entrypoint"], item["parameters"]),
        "entrypoint": item["entrypoint"],
        "io_contract": {
            "protocol": "function-json.v1",
            "language": "python",
            "input_schema": item["schema"],
            "output_schema": item["output_schema"],
            "limits": {
                "max_input_bytes": 65536,
                "max_output_bytes": 16384,
                "timeout_ms": 3000,
            },
            "errors": [
                "INVALID_JSON",
                "INVALID_INPUT",
                "STUDENT_EXCEPTION",
                "TIMEOUT",
                "OUTPUT_LIMIT",
                "SYSTEM_ERROR",
            ],
        },
        "examples": item["examples"],
        "test_manifest": {
            "oracle_boundary": "TRUSTED_RUNNER_ONLY",
            "public_groups": GROUPS,
            "hidden_case_count": 8,
            "hidden_cases_sha256": trusted_cases_sha256(item["task_id"]),
        },
        "rubric": {
            "version": "k12.codelab.rubric.v1",
            "deterministic_dimensions": [
                {"id": "F", "max_score": 60},
                {"id": "R", "max_score": 10},
            ],
            "score_scale": 70,
            "ai_feedback_non_authoritative": True,
        },
        "chapter_binding": {
            "release_key": RELEASE_KEY,
            "course_slug": COURSE,
            "chapter_slug": item["chapter"],
            "revision": 1,
            "stage": item["stage"],
            "knowledge_point_slugs": item["knowledge"],
        },
        "source": {
            "source_kind": "PROJECT_ORIGINAL",
            "source_path": f"curriculum/code-tasks/{item['task_id']}-r1.json",
            "source_sha256": "",
            "reference_solution_sha256": hashlib.sha256(
                solution.encode("utf-8")
            ).hexdigest(),
        },
    }
    unhashed = {key: value for key, value in payload.items() if key != "source"}
    payload["source"]["source_sha256"] = hashlib.sha256(
        canonical_json(unhashed).encode("utf-8")
    ).hexdigest()
    return payload


def build(check: bool = False) -> None:
    failures: list[str] = []
    SOLUTION_DIR.mkdir(parents=True, exist_ok=True)
    for item in SPECS:
        task_id = item["task_id"]
        solution_path = SOLUTION_DIR / f"{task_id}.py"
        solution = SOLUTIONS[task_id]
        if check:
            if (
                not solution_path.exists()
                or solution_path.read_text(encoding="utf-8") != solution
            ):
                failures.append(str(solution_path.relative_to(ROOT)))
        else:
            solution_path.write_text(solution, encoding="utf-8")

        payload = task_payload(item)
        for example in item["examples"]:
            actual = expected_output(task_id, example["input"])
            if actual != example["output"]:
                raise SystemExit(
                    f"{task_id}: example output mismatch: {actual!r} != {example['output']!r}"
                )
        path = CATALOG / f"{task_id}-r1.json"
        content = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
        if check:
            if not path.exists() or path.read_text(encoding="utf-8") != content:
                failures.append(str(path.relative_to(ROOT)))
        else:
            path.write_text(content, encoding="utf-8")

    if check:
        if failures:
            raise SystemExit("Generated task files differ: " + ", ".join(failures))
        print(f"{len(SPECS)} project tasks verified")
        return

    metadata = json.loads(METADATA.read_text(encoding="utf-8"))
    existing = {
        (entry["task_id"], entry["task_revision"]) for entry in metadata["items"]
    }
    for item in SPECS:
        key = (item["task_id"], 1)
        entry = {
            "task_id": item["task_id"],
            "task_revision": 1,
            "category": item["category"],
            "difficulty": item["difficulty"],
            "tags": item["tags"],
            "sort_order": item["sort_order"],
        }
        if key in existing:
            metadata["items"] = [
                entry if (row["task_id"], row["task_revision"]) == key else row
                for row in metadata["items"]
            ]
        else:
            metadata["items"].append(entry)
    METADATA.write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(
        f"{len(SPECS)} project tasks built; catalogue now has {len(metadata['items'])} entries"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    build(args.check)
