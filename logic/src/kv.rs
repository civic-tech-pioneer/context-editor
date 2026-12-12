//! The mod's own storage (`watane:host/state`), behind three functions so unit tests, which run
//! with no host imports, use an in-memory map instead (design/TECHNICAL.md 3).

#[cfg(not(test))]
pub fn get(key: &str) -> Option<Vec<u8>> {
    crate::watane::host::state::get(key).expect("state read")
}
#[cfg(not(test))]
pub fn put(key: &str, value: &[u8]) {
    crate::watane::host::state::put(key, value).expect("state write");
}
#[cfg(not(test))]
pub fn delete(key: &str) {
    crate::watane::host::state::delete(key).expect("state delete");
}

#[cfg(not(test))]
pub fn commit() -> Result<(), String> {
    crate::watane::host::state::commit()
        .map_err(|_| "The editor could not save this line. Reload and try again.".into())
}

#[cfg(test)]
pub fn commit() -> Result<(), String> { Ok(()) }

#[cfg(test)]
mod fake {
    use std::cell::RefCell;
    use std::collections::BTreeMap;

    thread_local! {
        static MAP: RefCell<BTreeMap<String, Vec<u8>>> = const { RefCell::new(BTreeMap::new()) };
    }

    pub fn get(key: &str) -> Option<Vec<u8>> {
        MAP.with(|m| m.borrow().get(key).cloned())
    }
    pub fn put(key: &str, value: &[u8]) {
        MAP.with(|m| m.borrow_mut().insert(key.to_string(), value.to_vec()));
    }
    pub fn delete(key: &str) {
        MAP.with(|m| m.borrow_mut().remove(key));
    }
    pub fn reset() {
        MAP.with(|m| m.borrow_mut().clear());
    }
    pub fn dump() -> BTreeMap<String, Vec<u8>> {
        MAP.with(|m| m.borrow().clone())
    }
}

#[cfg(test)]
pub use fake::{delete, dump, get, put, reset};
