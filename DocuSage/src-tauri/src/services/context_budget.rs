use super::ai_client::ChatMessage;
use super::document_pipeline::estimate_tokens;

// The worker still enforces the exact rendered template with its own tokenizer.
pub fn passage_limit(context: usize, prompt: &str, limit: usize) -> Result<usize, String> {
    let reply = (context / 4).min(512);
    let remaining =
        context.saturating_sub(reply + 192 + estimate_tokens(prompt).max(prompt.len() / 3));
    if remaining < 64 {
        return Err("BudgetExceeded: shorten the question".into());
    }
    Ok(remaining.min(limit))
}

pub fn compact(history: &mut Vec<ChatMessage>, budget: usize) {
    let mut remaining = budget;
    let mut start = history.len();
    while start >= 2 {
        let pair = &history[start - 2..start];
        if pair[0].sender != "user" || pair[1].sender != "bot" {
            break;
        }
        let cost = pair.iter().map(|m| m.text.len() + 16).sum::<usize>();
        if cost > remaining {
            break;
        }
        remaining -= cost;
        start -= 2;
    }
    history.drain(..start);
}

// Estimate the fully rendered remote turn, including punctuation and UTF-8
// expansion, before review. Never modify history after approval.
pub fn remote_history(
    history: &mut Vec<ChatMessage>,
    system: &str,
    question: &str,
) -> Result<(), String> {
    let cost = |s: &str| estimate_tokens(s).max(s.len().div_ceil(3));
    let fixed = cost(system)
        .saturating_add(cost(question))
        .saturating_add(512 + 192);
    if fixed > 8192 {
        return Err("BudgetExceeded: shorten the question or reduce the passage budget.".into());
    }
    compact(history, (8192 - fixed).min(6000));
    Ok(())
}

#[test]
fn reserves_reply_and_preserves_turns() {
    assert!(passage_limit(512, &"x".repeat(1000), 4000).is_err());
    let mut history = ["user", "bot", "user", "bot"]
        .into_iter()
        .map(|sender| ChatMessage {
            sender: sender.into(),
            text: "abc".into(),
        })
        .collect();
    compact(&mut history, 40);
    assert_eq!(history.len(), 2);
    assert_eq!(history[0].sender, "user");
    assert!(remote_history(&mut history, "", &"🙂".repeat(6000)).is_err());
    remote_history(&mut history, "", &"a".repeat(22440)).unwrap();
    assert!(history.is_empty());
}
