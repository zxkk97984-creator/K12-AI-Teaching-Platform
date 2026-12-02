def retrieval_best(query, chunks):
    wanted = set(query)
    scores = [len(wanted & set(chunk)) for chunk in chunks]
    return scores.index(max(scores))
