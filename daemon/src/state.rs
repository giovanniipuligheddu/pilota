//! System state: BOOT → WELCOME → HOME, with REVERSE shown on top whenever reverse is engaged.
//! Pure logic: time is passed in, so tests run instantly.

use crate::msg::Screen;
use std::time::{Duration, Instant};

pub const WELCOME_TIMEOUT: Duration = Duration::from_secs(10);
pub const IDLE_SHUTDOWN: Duration = Duration::from_secs(5 * 60);

#[derive(Debug, Clone, Copy)]
pub enum Event {
    DoorOpened,
    IgnitionOn,
    IgnitionOff,
    ReverseOn,
    ReverseOff,
    Touch,
}

pub struct Machine {
    /// Boot, Welcome or Home. Keeps running while reverse is shown on top.
    base: Screen,
    reverse: bool,
    ignition: bool,
    welcome_since: Option<Instant>,
    last_activity: Instant,
    shutdown_sent: bool,
}

impl Machine {
    pub fn new(now: Instant) -> Self {
        Machine {
            base: Screen::Boot,
            reverse: false,
            ignition: false,
            welcome_since: None,
            last_activity: now,
            shutdown_sent: false,
        }
    }

    pub fn screen(&self) -> Screen {
        if self.reverse { Screen::Reverse } else { self.base }
    }

    pub fn on(&mut self, ev: Event, now: Instant) {
        self.last_activity = now;
        self.shutdown_sent = false;
        match ev {
            Event::DoorOpened if self.base == Screen::Boot => {
                self.base = Screen::Welcome;
                self.welcome_since = Some(now);
            }
            Event::DoorOpened => {}
            Event::IgnitionOn => {
                self.ignition = true;
                self.base = Screen::Home;
            }
            Event::IgnitionOff => self.ignition = false,
            Event::ReverseOn => self.reverse = true,
            Event::ReverseOff => self.reverse = false,
            // a tap on the camera view must not dismiss what's underneath
            Event::Touch if self.reverse => {}
            Event::Touch if self.base == Screen::Welcome => self.base = Screen::Home,
            Event::Touch => {}
        }
    }

    /// Call regularly. Returns true once when the system should shut down.
    pub fn tick(&mut self, now: Instant) -> bool {
        if self.base == Screen::Welcome
            && self.welcome_since.is_some_and(|t| now - t >= WELCOME_TIMEOUT)
        {
            self.base = Screen::Home;
        }
        let due = !self.ignition && !self.shutdown_sent && now - self.last_activity >= IDLE_SHUTDOWN;
        self.shutdown_sent |= due;
        due
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Event::*;

    const S: Duration = Duration::from_secs(1);

    fn welcome() -> (Machine, Instant) {
        let t = Instant::now();
        let mut m = Machine::new(t);
        m.on(DoorOpened, t);
        (m, t)
    }

    #[test]
    fn door_opens_welcome() {
        let (m, _) = welcome();
        assert_eq!(m.screen(), Screen::Welcome);
    }

    #[test]
    fn welcome_ends_on_touch_timeout_or_ignition() {
        let (mut m, t) = welcome();
        m.on(Touch, t + S);
        assert_eq!(m.screen(), Screen::Home);

        let (mut m, t) = welcome();
        m.tick(t + 9 * S);
        assert_eq!(m.screen(), Screen::Welcome);
        m.tick(t + 10 * S);
        assert_eq!(m.screen(), Screen::Home);

        let (mut m, t) = welcome();
        m.on(IgnitionOn, t + S);
        assert_eq!(m.screen(), Screen::Home);
    }

    #[test]
    fn ignition_in_boot_goes_home() {
        let t = Instant::now();
        let mut m = Machine::new(t);
        m.on(IgnitionOn, t);
        assert_eq!(m.screen(), Screen::Home);
    }

    #[test]
    fn home_stays_home() {
        let (mut m, t) = welcome();
        m.on(Touch, t);
        m.on(DoorOpened, t + S);
        m.on(IgnitionOff, t + S);
        assert_eq!(m.screen(), Screen::Home);
    }

    #[test]
    fn reverse_returns_to_previous_screen() {
        let t = Instant::now();
        let mut m = Machine::new(t);
        for expected in [Screen::Boot, Screen::Welcome, Screen::Home] {
            m.on(ReverseOn, t);
            assert_eq!(m.screen(), Screen::Reverse);
            m.on(ReverseOff, t);
            assert_eq!(m.screen(), expected);
            m.on(if expected == Screen::Boot { DoorOpened } else { Touch }, t);
        }
    }

    #[test]
    fn chain_keeps_running_under_reverse() {
        let (mut m, t) = welcome();
        m.on(ReverseOn, t);
        m.on(Touch, t + S);
        m.tick(t + 2 * S);
        m.on(ReverseOff, t + 2 * S);
        assert_eq!(m.screen(), Screen::Welcome, "touch on camera view is ignored");

        m.on(ReverseOn, t + 3 * S);
        m.tick(t + 11 * S);
        assert_eq!(m.screen(), Screen::Reverse);
        m.on(ReverseOff, t + 11 * S);
        assert_eq!(m.screen(), Screen::Home, "welcome timed out while reversing");

        let (mut m, t) = welcome();
        m.on(ReverseOn, t);
        m.on(IgnitionOn, t + S);
        m.on(ReverseOff, t + 2 * S);
        assert_eq!(m.screen(), Screen::Home, "car started while reversing");
    }

    #[test]
    fn idle_shutdown_only_with_ignition_off_and_once() {
        let t = Instant::now();
        let mut m = Machine::new(t);
        assert!(!m.tick(t + IDLE_SHUTDOWN - S));
        assert!(m.tick(t + IDLE_SHUTDOWN));
        assert!(!m.tick(t + IDLE_SHUTDOWN + S), "fires once");

        let mut m = Machine::new(t);
        m.on(IgnitionOn, t);
        assert!(!m.tick(t + 2 * IDLE_SHUTDOWN), "never while ignition is on");
        m.on(IgnitionOff, t + 2 * IDLE_SHUTDOWN);
        assert!(m.tick(t + 3 * IDLE_SHUTDOWN), "counts from ignition off");
    }

    #[test]
    fn touch_resets_idle_timer() {
        let t = Instant::now();
        let mut m = Machine::new(t);
        m.on(Touch, t + 4 * 60 * S);
        assert!(!m.tick(t + IDLE_SHUTDOWN));
        assert!(m.tick(t + 4 * 60 * S + IDLE_SHUTDOWN));
    }
}
