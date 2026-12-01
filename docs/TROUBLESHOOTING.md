# Fadester for OBS: when something is off

A key or dial that cannot do its job says why, in a few words. Find the words below. The first line of the key's settings page names the cause in full, and the **Setup checklist** (click the line at the foot of any settings page) checks the usual causes for you.

When OBS goes away, the plugin reconnects by itself and every key shows the same short reason, with a broken-link picture.

## The key or dial says

| The key or dial says | What to do |
|---|---|
| **Turn on OBS WebSocket** | In OBS: **Tools > WebSocket Server Settings**, tick **Enable WebSocket server**. |
| **Press to open OBS** | OBS is not running on this computer. Press the key, the dial or the strip once: OBS opens and the keys come back by themselves when it answers. That press only opens OBS; it does not run the key's action. Turning a dial never opens OBS. To turn this off, on a Fadester for OBS key's settings page, click the **Fadester for OBS** line at its foot and untick **Press a key to open OBS when it isn't running** under **OBS connection**; on the settings page of a Midi Fadester key or dial (**Midi Fadester Fader (optional)**, **Midi Fadester Auto-fade (optional)**), the same switch is in the **OBS connection** section. The Neo Info Bar says **OBS isn't running** instead. |
| **Starting OBS…** | OBS is opening. If OBS does not answer within a minute, the key says what is wrong: OBS waiting on a question in its own window (answer it), or its WebSocket off (**Turn on OBS WebSocket**). |
| **OBS not found** | No installed OBS was found on this computer (Windows: the OBS Studio installer's place, or Program Files; Mac: OBS in Applications). Install OBS Studio from obsproject.com and press again. A portable OBS, or one in another folder, can't be opened from a key: start it yourself, or untick **Press a key to open OBS when it isn't running**. |
| **Couldn't open OBS** | OBS was found but would not start. Start it yourself; the plugin connects by itself. |
| **Start OBS** | OBS is not running on this computer, and **Press a key to open OBS when it isn't running** is off (or the plugin could not tell whether OBS runs). Start OBS; the plugin connects by itself. |
| **OBS not connected** | OBS is on another computer, or has never saved its WebSocket settings, or OBS runs on this computer but does not answer yet (a question in OBS's own window, a different port); the plugin cannot tell which. Start OBS and tick **Enable WebSocket server**, or check the host and port under **OBS on another computer, or another port** at the foot of the settings page. The settings page's first line names the cause in full. |
| **Wrong password** | A password you typed wins over the one OBS saved. With OBS on this computer, open the line at the foot of the settings page and press **Use OBS's own password**. For OBS on another computer, copy the password from OBS's **Tools > WebSocket Server Settings > Show Connect Info** into **OBS on another computer, or another port** and press **Save for all controls & test**. Meanwhile the plugin tries again every 30 seconds and says so. |
| **Scene T-bar needs OBS Studio Mode**, **Preview selection needs OBS Studio Mode** | Turn on Studio Mode in OBS (the **Studio Mode** button under **Controls**, at the bottom right), or open the layout again with **Turn on Studio Mode and open**. The Regular Mode layouts have no Preview or T-bar. |
| **Choose a different Preview** | The T-bar needs Preview and Program to be two different scenes. Pick another scene in Preview. |
| **Not set up**, **Choose a source**, **Choose a filter**, **Choose a Playlister** | That key or dial is not bound yet. Click it in Stream Deck to open its settings and pick the control, source, filter or Playlister. VJ Rig and Playlister Transport keys ship unbound on purpose. |
| **Needs Midi Fadester**, **Playlister missing** | Install that OBS plugin (Visual Sidechain comes with Midi Fadester 0.9.0 or newer), or switch to the scene collection that has the source. |
| **Companion offline**, **Whole mix is off** | An **All OBS mixer inputs** key or dial needs Fadester Companion. Start it and connect it to the same OBS. Then, on its **Setup** tab, click **Show ▾** on the **Optional   Fade all OBS mixer inputs** line and tick **Enable All OBS mixer inputs**. |
| **PANIC SENT** | Visual Sidechain's Panic is on. Hold **Restore visuals** for 0.8 s to bring the effects back. |
| **NOT LOADED**, **NO DECK** (Tape Deck) | Visual Sidechain is not in OBS, or no Tape Deck filter was found. See [ACTIONS.md](ACTIONS.md#tape-deck). |

## Other things

| What happens | What to do |
|---|---|
| A key changed the picture on Program in Studio Mode | A scene's content is shared: when Preview and Program show the same scene, layer edits change both. The control is framed red and labels that scene PROGRAM. |
| A numbered scene key does nothing | OBS has fewer scenes than the number. Add a scene, or pin the key to a named scene in its settings page. |
| *Fadester for OBS* is listed twice in Stream Deck's actions | A copy from before 0.10 is still installed beside the current one: up to 0.9.x the plugin had another ID, and Stream Deck holds the two IDs as two plugins. In Stream Deck, click the gear icon (top right of the window) to open **Preferences**, choose the **Plugins** tab, select the *Fadester for OBS* with the lower version number in the list and click the minus button (**−**) at the bottom left of the list. Keys and dials placed from it then show a question mark: place them again from the current copy. |
| The T-bar dial makes OBS's window flash white | The dial cannot reach OBS's own slider (over the network, another transition than Fade, OBS minimised or elevated, or no Accessibility on macOS) and Midi Fadester 1.6.0 is not in that OBS. The picture OBS sends out stays clean. See [ACTIONS.md](ACTIONS.md#volume--t-bar). |
| The T-bar dial's settings page says **Midi Fadester in OBS did not answer, so the T-bar is off for now** | Midi Fadester was asked three times when Fadester for OBS connected and gave no clear answer. The other keys work. Connecting took about 4 s longer while it was asked. The next connection to OBS asks again, for example after OBS restarts. |

VJster keys (**EXTENSION OFF**, **PORT IN USE** and so on): [vjster/INSTALL.md](vjster/INSTALL.md#when-something-is-off). OpenDeck: [OPENDECK.md](OPENDECK.md#when-something-is-off).
