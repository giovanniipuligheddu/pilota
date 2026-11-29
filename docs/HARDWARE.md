# Hardware

## Parts

| Part | Notes |
|------|-------|
| Raspberry Pi 5, 4 GB | Target board |
| Active Cooler (or case with fan) | Required; cars get hot |
| Touch display | Any DSI or HDMI + USB touch screen, 1024×600 or larger. Production panel: 1024×720 |
| 12 V → 5 V 5 A buck converter | Automotive-grade, wide input range (8–36 V), handles cranking dips |
| Storage | A2 microSD, or NVMe SSD via M.2 HAT+ (recommended) |
| RTC battery | Pi 5 has a built-in RTC; add the official battery so the clock survives power-off |
| USB audio / DAC (optional) | The Pi 5 has no 3.5 mm jack; use HDMI audio, a USB DAC or an I²S DAC HAT |
| USB GPS receiver (optional) | Works with gpsd |
| ELM327 OBD-II adapter (optional) | USB preferred over Bluetooth for reliability |
| USB / analog reverse camera (optional) | |

## Power

The Pi 5 wants **5 V at up to 5 A**. Under-powered, it limits USB current and may throttle.

The Pi is powered from the **permanent 12 V (battery)** feed, all the time. When it isn't
running, it sits halted in low-power mode (`POWER_OFF_ON_HALT=1` in the bootloader EEPROM
config) and draws a few mA. Check the buck converter's own standby draw too: it is never off.

### Car signals

All of these reach the Pi through an opto-isolator — **never** 12 V straight into a GPIO.

| Signal | Typical source | Used for |
|--------|----------------|----------|
| Unlock / door | Door courtesy-light switch or central-locking output | Wakes the Pi (wired to the Pi 5 power-button pads); door open → WELCOME |
| Ignition (ACC/ON) | Switched 12 V | WELCOME → HOME; ignition off starts the idle timer |
| Reverse | Reverse-light feed | Switches to the rear camera |

Pin assignment is still open; until then, the daemon reads these from its terminal.

### Power cycle

1. Car unlocked → the door/unlock signal "presses" the power button → Pi boots (~10–15 s).
2. Ignition off and no touch for 5 minutes → PiLota shuts down cleanly and the Pi halts again.

See "System states" in [ARCHITECTURE.md](ARCHITECTURE.md) for what the screen shows in between.
