//! A link identifies supplied text. It makes no assertion about factual support.
use super::context_engine::ContextTelemetry;

fn linked(answer: &str, alias: &str, text: &str) -> bool {
    let marker = format!("[{alias}]");
    let mut seen = false;
    let mut fence = None;
    for line in answer.lines() {
        let trimmed = line.trim_start();
        if let Some(delimiter) = ["```", "~~~"].into_iter().find(|d| trimmed.starts_with(d)) {
            if fence.is_none() {
                fence = Some(delimiter);
            } else if fence == Some(delimiter) {
                fence = None;
            }
            continue;
        }
        if fence.is_some() || line.starts_with("    ") {
            continue;
        }
        for (offset, _) in line.match_indices(&marker) {
            let before = &line[..offset];
            let after = &line[offset + marker.len()..];
            if after.starts_with(['(', '[', ':'])
                || before.ends_with(['\\', '!'])
                || before.matches('`').count() % 2 != 0
            {
                continue;
            }
            let segment = before.rsplit_once(']').map_or(before, |(_, s)| s);
            let normalized = segment.replace(['“', '”'], "\"");
            let parts: Vec<_> = normalized.split('"').collect();
            if parts.len() % 2 == 0
                || parts.iter().skip(1).step_by(2).any(|quote| {
                    let Some(i) = text.find(*quote) else {
                        return true;
                    };
                    quote.trim().is_empty()
                        || text[i..]
                            .chars()
                            .next()
                            .is_none_or(|ch| text[i + ch.len_utf8()..].contains(*quote))
                })
            {
                return false;
            }
            seen = true;
        }
    }
    seen
}
pub fn mark(answer: &str, telemetry: &mut ContextTelemetry) {
    telemetry.invalid_aliases.clear();
    for c in &mut telemetry.citations {
        c.cited = linked(answer, &c.alias, &c.evidence.text);
    }
    for rest in answer.split("[E").skip(1) {
        let Some((digits, _)) = rest.split_once(']') else {
            continue;
        };
        if digits.is_empty() || digits.len() > 6 || !digits.bytes().all(|b| b.is_ascii_digit()) {
            continue;
        }
        let alias = format!("E{digits}");
        if !telemetry
            .citations
            .iter()
            .any(|c| c.alias == alias && c.cited)
            && !telemetry.invalid_aliases.contains(&alias)
        {
            telemetry.invalid_aliases.push(alias);
            if telemetry.invalid_aliases.len() >= 30 {
                break;
            }
        }
    }
}

#[test]
fn exact_links_and_unambiguous_quotes() {
    assert!(linked("“30 days” [E1]", "E1", "within 30 days."));
    assert!(!linked("“31 days” [E1]", "E1", "within 30 days."));
    assert!(!linked("“fee” [E1]", "E1", "fee fee"));
    assert!(!linked("[E10]", "E1", "test"));
    assert!(!linked("[E1](https://example.org)", "E1", "test"));
    assert!(!linked("“aa” [E1]", "E1", "aaa"));
    assert!(!linked("`[E1]`", "E1", "test"));
    assert!(!linked("```\n[E1]\n```", "E1", "test"));
    assert!(!linked("“yes” [E1] “no” [E1]", "E1", "yes"));
    assert!(linked("“yes” [E1] “no” [E2]", "E2", "no"));
    assert!(linked("“🧾” [E1]", "E1", "a🧾b"));
}
