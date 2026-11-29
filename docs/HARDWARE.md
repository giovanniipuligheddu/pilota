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

Car wiring has two feeds:

- **Permanent 12 V (battery):** powers the Pi so it can shut down cleanly.
- **Switched 12 V (ignition/ACC):** used only as a *signal* that the car is on.

Planned shutdown flow:

1. ACC goes low → GPIO input sees it (through an opto-isolator or voltage divider — **never** 12 V straight into a GPIO).
2. PiLota waits a grace period (e.g. 30 s) in case the engine is restarted.
3. PiLota runs a clean shutdown.
4. A power controller cuts the permanent feed after the Pi halts, so it does not drain the battery.

Ready-made ignition power controllers exist and are a safer start than a custom circuit.
