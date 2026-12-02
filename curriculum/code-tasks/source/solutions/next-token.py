def next_token(tokens):
    counts = {}
    for token in tokens:
        counts[token] = counts.get(token, 0) + 1
    best = max(counts.values())
    return min(token for token, count in counts.items() if count == best)
