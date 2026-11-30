"use strict";

angular.module('trikatuka2').controller('WipeCtrl', function ($scope, users, WipeService, $rootScope) {
    $scope.categories = WipeService.categories;
    $scope.selected = {};
    $scope.categories.forEach(function (c) { $scope.selected[c.key] = true; });
    $scope.scanned = null;
    $scope.status = '';
    $scope.busy = false;

    function newUser() { return users.user2; }

    function accountName(user) {
        return user && user.data ? (user.data.display_name || user.data.id) : '?';
    }

    function sameAccount() {
        return users.user1 && users.user1.data && users.user2 && users.user2.data &&
            users.user1.data.id === users.user2.data.id;
    }

    $scope.newAccountName = function () { return accountName(newUser()); };

    $scope.ready = function () {
        return !$scope.busy && newUser() && newUser().authData && newUser().data && !sameAccount();
    };

    $scope.sameAccount = sameAccount;

    $scope.clearScan = function () { $scope.scanned = null; };

    function selectedKeys() {
        return $scope.categories.map(function (c) { return c.key; })
            .filter(function (k) { return $scope.selected[k]; });
    }

    $scope.count = function (key) {
        return $scope.scanned && $scope.scanned[key] ? $scope.scanned[key].length : null;
    };

    $scope.scan = async function () {
        if (!$scope.ready()) { return; }
        $scope.busy = true;
        $scope.scanned = null;
        $scope.status = 'Scanning ' + accountName(newUser()) + '…';
        $rootScope.$broadcast('DISABLE_VIEW');
        try {
            $scope.scanned = await WipeService.scan(newUser(), selectedKeys());
            $scope.status = 'Scan done. Review the counts, then press "Wipe".';
        } catch (e) {
            console.error(e);
            $scope.status = 'Scan failed: ' + (e && (e.message || e.status) || 'unknown error') + '. Check the console.';
        }
        $scope.busy = false;
        $rootScope.$broadcast('ENABLE_VIEW');
        $scope.$applyAsync();
    };

    $scope.wipe = async function () {
        if (!$scope.ready() || !$scope.scanned) { return; }
        var user = newUser();
        var lines = Object.keys($scope.scanned).map(function (k) {
            var cat = _.find($scope.categories, { key: k });
            return '  ' + cat.label + ': ' + $scope.scanned[k].length;
        });
        var typed = prompt(
            'This removes from the NEW account "' + accountName(user) + '":\n\n' + lines.join('\n') +
            '\n\nThe old account is not touched. Unliked songs/albums/artists/podcasts cannot be restored ' +
            '(deleted playlists can, for 90 days).\n\nType WIPE to continue.');
        if (typed !== 'WIPE') {
            $scope.status = 'Wipe cancelled.';
            $scope.$applyAsync();
            return;
        }
        $scope.busy = true;
        $rootScope.$broadcast('DISABLE_VIEW');
        try {
            var result = await WipeService.wipe(user, $scope.scanned, function (done, total) {
                $scope.status = 'Removing… ' + done + ' / ' + total;
                $scope.$applyAsync();
            });
            $scope.status = result.failed.length
                ? 'Done with errors: ' + result.failed.length + ' of ' + result.total + ' items could not be removed (see console). Scan again and retry.'
                : 'Done: removed ' + result.total + ' items. Scan again to confirm everything is gone.';
            $scope.scanned = null;
        } catch (e) {
            console.error(e);
            $scope.status = 'Wipe failed: ' + (e && (e.message || e.status) || 'unknown error') + '. Check the console.';
        }
        $scope.busy = false;
        $rootScope.$broadcast('ENABLE_VIEW');
        $scope.$applyAsync();
    };

    $scope.$on('USER_LOGGED_OUT', function (event, user) {
        if (user.id === 'user2') {
            $scope.scanned = null;
            $scope.status = '';
        }
    });
});
