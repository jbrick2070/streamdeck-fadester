// SPDX-License-Identifier: GPL-2.0-or-later
// VJster extension options page: mounts the shared settings & link controller.

import { mountSettings } from "./settings-view.js";

const handle = mountSettings(document);
window.addEventListener("pagehide", () => handle.dispose(), { once: true });
