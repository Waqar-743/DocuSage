//! A link identifies supplied text. It makes no assertion about factual support.
use super::context_engine::ContextTelemetry;

fn linked(answer: &str, alias: &str, text: &str) -> bool {
    let marker = format!("[{alias}]");
    for line in answer.lines() {
        let Some((before, after)) = line.split_once(&marker) else {
            continue;
        };
        if after.starts_with('(') || before.ends_with('\\') {
            continue;
        }
        let normalized = before.replace(['“', '”'], "\"");
        let parts: Vec<_> = normalized.split('"').collect();
        if parts.len() % 2 == 1
            && parts
                .iter()
                .skip(1)
                .step_by(2)
                .all(|quote| !quote.is_empty() && text.matches(*quote).count() == 1)
        {
            return true;
        }
    }
    false
}
pub fn mark(answer: &str, telemetry: &mut ContextTelemetry) {
    for c in &mut telemetry.citations {
        c.cited = linked(answer, &c.alias, &c.evidence.text);
    }
}

#[test]
fn exact_links_and_unambiguous_quotes() {
    assert!(linked("“30 days” [E1]", "E1", "within 30 days."));
    assert!(!linked("“31 days” [E1]", "E1", "within 30 days."));
    assert!(!linked("“fee” [E1]", "E1", "fee fee"));
    assert!(!linked("[E10]", "E1", "test"));
    assert!(!linked("[E1](https://example.org)", "E1", "test"));
}
