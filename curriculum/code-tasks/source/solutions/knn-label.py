def knn_label(points, query, k):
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
