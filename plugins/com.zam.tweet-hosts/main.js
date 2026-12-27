// Zam plugin: More Tweet Embeds (com.zam.tweet-hosts)
//
// Gives status links on the sites listed in its settings the tweet card Zam
// shows for x.com links. Zam does the matching, and skips an entry that isn't
// a hostname or a URL.
//
// Written purely against the `zam` host API. The settings schema is in
// manifest.json; it has no text of its own to translate.

let added = null;

export function onload(zam) {
    zam.settings.define(zam.plugin.manifest.settings);
    const apply = () => {
        added?.dispose();
        const sites = zam.settings.get("sites", []);
        added = zam.messages.addTweetHosts(sites.map((s) => s.host));
    };
    apply();
    zam.settings.onChange(apply);
}

export function onunload() {
    added?.dispose();
    added = null;
}
