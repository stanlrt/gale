//! What a run left out of what its config asks for.
//!
//! By default gale warns about most of these and carries on, so that moving a
//! project over from Stylelint does not stop at the first rule gale lacks.
//! The CLI's `--strict-config` reads this record and fails the run instead.

use std::collections::BTreeMap;
use std::sync::{LazyLock, Mutex};

/// Each message, and whether it has been printed.
static LEFT_OUT: LazyLock<Mutex<BTreeMap<String, bool>>> =
  LazyLock::new(|| Mutex::new(BTreeMap::new()));

fn record() -> std::sync::MutexGuard<'static, BTreeMap<String, bool>> {
  LEFT_OUT.lock().unwrap_or_else(|e| e.into_inner())
}

/// Print `message` to stderr and record it.
pub fn warn(message: impl Into<String>) {
  let message = message.into();
  eprintln!("{message}");
  record().insert(message, true);
}

/// Record something a run without `--strict-config` says nothing about.
pub(crate) fn note(message: String) {
  record().entry(message).or_insert(false);
}

/// How much was left out, after printing whatever has not been said yet.
pub fn report_left_out() -> usize {
  let mut record = record();
  for (message, printed) in record.iter_mut() {
    if !*printed {
      eprintln!("{message}");
      *printed = true;
    }
  }
  record.len()
}
