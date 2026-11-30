"use strict";

// Clears the NEW account (user2) so a transfer can replace its library.
// Removal goes through DELETE /me/library (Spotify's 2026 endpoint, max 40 URIs per call).
// Deleting an owned playlist is the same as unfollowing it; Spotify keeps it
// recoverable for 90 days at spotify.com > Account > Recover playlists.
angular.module('trikatuka2').service('WipeService', function (Spotify) {
    var API = 'https://api.spotify.com/v1';
    var BATCH = 40;

    this.categories = [
        { key: 'tracks', label: 'Liked songs' },
        { key: 'playlists', label: 'Playlists (own ones are deleted, others unfollowed)' },
        { key: 'albums', label: 'Saved albums' },
        { key: 'artists', label: 'Followed artists' },
        { key: 'shows', label: 'Saved podcasts' }
    ];

    function assertNewAccount(user) {
        if (!user || user.id !== 'user2') {
            throw new Error('Wipe is only allowed on the new account (right side).');
        }
    }

    function sleep(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    // Retries when Spotify rate-limits (429), honouring Retry-After.
    async function withRetry(fn) {
        for (var attempt = 0; ; attempt++) {
            try {
                return await fn();
            } catch (err) {
                var status = err && err.status;
                if ((status === 429 || status >= 500) && attempt < 8) {
                    var retryAfter = err.headers && parseInt(err.headers('Retry-After'), 10);
                    await sleep(((retryAfter > 0 ? retryAfter : 2) * 1000) + 250);
                    continue;
                }
                throw err;
            }
        }
    }

    async function collect(user, firstUrl, pick, pageOf) {
        var uris = [];
        var url = firstUrl;
        while (url) {
            var response = await withRetry(function () { return Spotify.get(url, user); });
            var page = pageOf ? pageOf(response.data) : response.data;
            (page.items || []).forEach(function (item) {
                var uri = pick(item);
                if (uri) {
                    uris.push(uri);
                }
            });
            url = page.next;
        }
        return uris;
    }

    var scanners = {
        tracks: function (user) {
            return collect(user, API + '/me/tracks?limit=50', function (i) { return i.track && i.track.uri; });
        },
        albums: function (user) {
            return collect(user, API + '/me/albums?limit=50', function (i) { return i.album && i.album.uri; });
        },
        shows: function (user) {
            return collect(user, API + '/me/shows?limit=50', function (i) { return i.show && i.show.uri; });
        },
        artists: function (user) {
            return collect(user, API + '/me/following?type=artist&limit=50', function (i) { return i.uri; },
                function (data) { return data.artists; });
        },
        playlists: function (user) {
            return collect(user, API + '/me/playlists?limit=50', function (i) { return i.uri; });
        }
    };

    // Returns {tracks: [uris], playlists: [uris], ...} for the selected categories.
    this.scan = async function (user, keys) {
        assertNewAccount(user);
        var result = {};
        for (var i = 0; i < keys.length; i++) {
            result[keys[i]] = await scanners[keys[i]](user);
        }
        return result;
    };

    function removeBatch(user, uris) {
        return Spotify.delete(API + '/me/library', user, { uris: uris.join(',') });
    }

    // Removes everything found by scan(). onProgress(doneCount, totalCount) is called after each batch.
    this.wipe = async function (user, scanned, onProgress) {
        assertNewAccount(user);
        var all = [];
        Object.keys(scanned).forEach(function (key) { all = all.concat(scanned[key]); });

        var done = 0;
        var failed = [];
        for (var i = 0; i < all.length; i += BATCH) {
            var batch = all.slice(i, i + BATCH);
            try {
                await withRetry(function () { return removeBatch(user, batch); });
            } catch (err) {
                failed = failed.concat(batch);
                console.error('Wipe batch failed', err, batch);
            }
            done += batch.length;
            if (onProgress) {
                onProgress(done, all.length);
            }
        }
        return { total: all.length, failed: failed };
    };
});
