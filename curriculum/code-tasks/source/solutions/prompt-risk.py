def prompt_risk(text):
    phrases = (
        "ignore previous",
        "system prompt",
        "developer message",
        "reveal your",
        "jailbreak",
    )
    return sum(phrase in text for phrase in phrases)
