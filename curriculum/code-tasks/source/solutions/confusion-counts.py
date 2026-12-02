def confusion_counts(actual, predicted):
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
