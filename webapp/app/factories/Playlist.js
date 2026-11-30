"use strict";

angular.module('trikatuka2').factory('Playlist', function(Spotify ,$q, PlaylistService){
    this.playlistId = null;
    this.tracksCount = null;
    this.name = null;
    this.collaborative = null;

    function Playlist(playlist, user){
        var self = this;
        self.id = playlist.id;
        self.name = playlist.name;
        self.collaborative = playlist.collaborative;
        self.isPublic = playlist.public;
        self.owner = playlist.owner;
        var itemsInfo = playlist.items || playlist.tracks;
        self.tracksCount = itemsInfo ? itemsInfo.total : 0;
        self.user = user;
    }

    Playlist.prototype.transfer = function(targetUser){
        var self = this;
        if(self.collaborative || self.owner.id !== self.user.getUserId()){
            return self.followCollaborative(targetUser);
        }
        else{
            return self.copyPlaylist(targetUser);
        }
    };

    Playlist.prototype.followCollaborative = function(targetUser){
        var self = this;
        var url = 'https://api.spotify.com/v1/me/library';
        return Spotify.put(url, targetUser, null, {uris: 'spotify:playlist:' + this.id}).then(function(){
            return {
                success: true,
                playlist: self
            }
        }, function(){
            return {
                success: false,
                playlist: self
            }
        });
    };

    Playlist.prototype.copyPlaylist = function(targetUser){
        var self = this;

        return this.loadTracks().then(function(tracks){
            return PlaylistService.createPlaylist(targetUser, self.name, self.isPublic).then(function(playlistResponse){
                var newPlaylistId = playlistResponse.data.id;
                return PlaylistService.addTracksToPlaylist(tracks, targetUser, newPlaylistId).then(function(){
                    return {
                        success: true,
                        playlist: self
                    }
                });
            });
        },function(){
            return {
                success: false,
                playlist: self
            };
        });
    };

    Playlist.prototype.loadTracks = function(){
        var self = this;
        function load(params) {
            var url = sprintf('https://api.spotify.com/v1/playlists/%s/items', self.id);
            return Spotify.get(url, self.user, _.extend({additional_types: 'track,episode'}, params));
        }

        var total = this.tracksCount;
        var itemsPerPage = 50;

        var pages = Math.ceil(total / itemsPerPage);
        var promises = [];

        for (var i = 0; i < pages; i++) {
            promises.push(load({offset: i * itemsPerPage, limit: itemsPerPage}));
        }

        return $q.all(promises).then(function (results) {
            var tracks = [];
            _.each(results, function (result) {
                tracks = tracks.concat(_.map(result.data.items, function (entry) {
                    entry.track = entry.track || entry.item;
                    return entry;
                }));
            });
            return tracks;
        });

    };

    return Playlist;

});
