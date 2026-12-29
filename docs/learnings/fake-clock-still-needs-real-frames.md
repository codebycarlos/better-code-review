# A fake clock still needs real frames

**Problem.** We put the slow browser tests on Playwright's fake clock and ran six at a time. Moving the clock on was not enough for scrolling or `IntersectionObserver`, which need the browser to draw a real frame.

**What worked.** A small helper moves the clock in steps of up to 400ms and waits 20ms of real time after each. One scrolling test stayed on the real clock.

Later, another test advanced the clock a fixed amount and then waited for a box. The box could not appear, because the clock had stopped. It now keeps advancing until the box is there.

**Do this.** Use the fake clock for timers and debounces. Step it and let a frame through. When you wait for an element, keep the clock moving.

**Commits.** `1d76463`, `03e99be`
