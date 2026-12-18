// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {
    FHE,
    euint8,
    euint16,
    euint64,
    euint128,
    ebool,
    externalEuint8,
    externalEuint64
} from "@fhevm/solidity/lib/FHE.sol";
import {Batch, Side, Result, Mode} from "./Clearing.sol";

interface IConf {
    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64);
    function confidentialTransfer(address to, euint64 amount) external returns (euint64);
}

struct Receipt {
    address owner;
    uint64 batch;
    bool buy;
    bool claimed;
    euint8 limit;
    euint64 requested;
    euint64 q;
    euint64 need;
    euint64 escrow;
    euint64 fill;
    euint64 delivered;
    euint64 payment;
    euint64 refund;
    euint64 baseDebt;
    euint64 quoteDebt;
}

struct Order {
    Receipt data;
    address[] viewers;
    euint64[32] snap;
    euint64 start;
    euint64 end;
}

/// @notice Linked order-taking, pro-rata rationed delivery, and shortfall accounting library.
/// @dev Supports proportional scaling by actual wrapped token supply W:
///      delivered_i = floor(W * X_i / S) - floor(W * X_{i-1} / S).
///      When W % S == 0 this simplifies identically to fill_i * (W / S) with no extra division.
library Orders {
    uint64 internal constant MAX_Q = 1 << 30;

    error NotPrepared();
    error AlreadyPrepared();
    error UnauthorizedViewer();

    /// @dev 5-bit encrypted mux: p_L from the plaintext ladder table.
    function _price(uint64[] storage prices, euint8 L) internal returns (euint64) {
        uint256 n = 32;
        uint256 K = prices.length;
        euint64[16] memory lv;
        ebool b0 = FHE.ne(FHE.and(L, uint8(1)), uint8(0));
        for (uint256 j = 0; j < n / 2; j++) {
            uint256 a = 2 * j;
            uint256 c = 2 * j + 1;
            if (a > K - 1) a = K - 1;
            if (c > K - 1) c = K - 1;
            lv[j] = FHE.select(b0, FHE.asEuint64(prices[c]), FHE.asEuint64(prices[a]));
        }
        uint256 m = n / 2;
        for (uint8 i = 1; i < 5; i++) {
            ebool bi = FHE.ne(FHE.and(L, uint8(1) << i), uint8(0));
            for (uint256 j = 0; j < m / 2; j++) {
                lv[j] = FHE.select(bi, lv[2 * j + 1], lv[2 * j]);
            }
            m /= 2;
        }
        return lv[0];
    }

    function isFunded(euint64 q, euint64 need, euint64 t) internal returns (ebool) {
        return FHE.and(FHE.and(FHE.gt(q, uint64(0)), FHE.gt(need, uint64(0))), FHE.eq(t, need));
    }

    function take(
        Order storage o,
        Batch storage s,
        IConf token,
        externalEuint64 quantity,
        externalEuint8 limit,
        bytes calldata proof
    ) external {
        Receipt storage r = o.data;
        r.limit = FHE.min(FHE.fromExternal(limit, proof), uint8(s.prices.length - 1));
        r.requested = FHE.min(FHE.fromExternal(quantity, proof), MAX_Q);
        r.need = r.buy ? FHE.mul(r.requested, _price(s.prices, r.limit)) : r.requested;
        FHE.allowTransient(r.need, address(token));
        r.escrow = token.confidentialTransferFrom(msg.sender, address(this), r.need);
        ebool funded = isFunded(r.requested, r.need, r.escrow);
        r.q = FHE.select(funded, r.requested, FHE.asEuint64(0));
        FHE.allowThis(r.limit);
        FHE.allowThis(r.requested);
        FHE.allowThis(r.q);
        FHE.allowThis(r.need);
        FHE.allowThis(r.escrow);
        _inputs(r, r.owner);
        _add(o, r.buy ? s.bids : s.asks, funded, uint8(s.prices.length));
    }

    function _add(Order storage o, Side storage side, ebool funded, uint8 n) private {
        side.funded = FHE.add(side.funded, FHE.asEuint16(funded));
        FHE.allowThis(side.funded);
        Receipt storage r = o.data;
        euint64 z = FHE.asEuint64(0);
        for (uint8 k; k < n; k++) {
            o.snap[k] = side.totals[k];
            ebool active = r.buy ? FHE.ge(r.limit, k) : FHE.le(r.limit, k);
            euint64 next = FHE.add(_zeroIfUnset(o.snap[k], z), FHE.select(active, r.q, z));
            FHE.allowThis(next);
            side.totals[k] = next;
        }
    }

    function _zeroIfUnset(euint64 value, euint64 z) private pure returns (euint64) {
        return euint64.unwrap(value) == bytes32(0) ? z : value;
    }

    function disclose(Order storage o, address viewer) external {
        if (o.data.owner != msg.sender || viewer == address(0) || viewer == msg.sender || o.viewers.length >= 3) {
            revert UnauthorizedViewer();
        }
        for (uint256 i; i < o.viewers.length; i++) {
            if (o.viewers[i] == viewer) revert UnauthorizedViewer();
        }
        o.viewers.push(viewer);
        _inputs(o.data, viewer);
        if (o.data.claimed) _outputs(o.data, viewer);
    }

    function _inputs(Receipt storage r, address who) private {
        FHE.allow(r.limit, who);
        FHE.allow(r.requested, who);
        FHE.allow(r.q, who);
        FHE.allow(r.need, who);
        FHE.allow(r.escrow, who);
    }

    function _outputs(Receipt storage r, address who) private {
        FHE.allow(r.fill, who);
        FHE.allow(r.delivered, who);
        FHE.allow(r.payment, who);
        FHE.allow(r.refund, who);
        FHE.allow(r.baseDebt, who);
        FHE.allow(r.quoteDebt, who);
    }

    function _sync(Order storage o) private {
        Receipt storage r = o.data;
        FHE.allowThis(r.fill);
        FHE.allowThis(r.delivered);
        FHE.allowThis(r.payment);
        FHE.allowThis(r.refund);
        FHE.allowThis(r.baseDebt);
        FHE.allowThis(r.quoteDebt);
        _outputs(r, r.owner);
        for (uint256 i; i < o.viewers.length; i++) {
            _outputs(r, o.viewers[i]);
        }
    }

    /// @dev Cumulative share floor(Tt * v / At) of a layer; full layer returns v directly.
    function _cum(uint64 Tt, uint64 At, euint64 v) internal returns (euint64) {
        if (Tt == At) return v;
        if (Tt == 0) return FHE.asEuint64(0);
        return FHE.asEuint64(FHE.div(FHE.mul(FHE.asEuint128(v), uint128(Tt)), uint128(At)));
    }

    /// @dev floor(W * x / S) using euint128 intermediate to avoid uint64 overflow.
    function _floorScale(euint64 x, uint64 W, uint64 S) private returns (euint64) {
        return FHE.asEuint64(FHE.div(FHE.mul(FHE.asEuint128(x), uint128(W)), uint128(S)));
    }

    function rationed(Result memory a, bool buy) internal pure returns (bool) {
        return a.buyersRationed == buy && a.volume < a.level;
    }

    function _endpoints(Order storage o, Result memory a) private returns (euint64 start, euint64 end) {
        Receipt storage r = o.data;
        euint64 z = FHE.asEuint64(0);
        euint64 all = _zeroIfUnset(o.snap[a.k], z);
        if (!rationed(a, r.buy)) {
            ebool eligible = r.buy ? FHE.ge(r.limit, a.k) : FHE.le(r.limit, a.k);
            return (all, FHE.add(all, FHE.select(eligible, r.q, z)));
        }
        euint64 prior;
        if (r.buy) prior = a.k < 31 ? _zeroIfUnset(o.snap[a.k + 1], z) : z;
        else prior = a.k > 0 ? _zeroIfUnset(o.snap[a.k - 1], z) : z;
        return _partial(r, a, prior, FHE.sub(all, prior), z);
    }

    function _partial(Receipt storage r, Result memory a, euint64 prior, euint64 prefix, euint64 z)
        private
        returns (euint64 start, euint64 end)
    {
        uint64 quota = a.volume - a.priority;
        uint64 denominator = a.level - a.priority;
        euint64 w = FHE.select(FHE.eq(r.limit, a.k), r.q, z);
        ebool better = r.buy ? FHE.gt(r.limit, a.k) : FHE.lt(r.limit, a.k);
        start = FHE.add(prior, _cum(quota, denominator, prefix));
        euint64 afterPrior = FHE.add(prior, FHE.select(better, r.q, z));
        end = FHE.add(afterPrior, _cum(quota, denominator, FHE.add(prefix, w)));
    }

    function prepare(Order storage o, Result memory a) external {
        if (FHE.isInitialized(o.start)) revert AlreadyPrepared();
        (o.start, o.end) = _endpoints(o, a);
        FHE.allowThis(o.start);
        FHE.allowThis(o.end);
    }

    function _fill(Order storage o, Result memory a) private returns (euint64) {
        Receipt storage r = o.data;
        if (!rationed(a, r.buy)) {
            ebool eligible = r.buy ? FHE.ge(r.limit, a.k) : FHE.le(r.limit, a.k);
            return FHE.select(eligible, r.q, FHE.asEuint64(0));
        }
        (euint64 start, euint64 end) = _endpoints(o, a);
        return FHE.sub(end, start);
    }

    function deliver(Order storage o, Batch storage s, IConf base, IConf quote, uint64 wrappedBase) external {
        Receipt storage r = o.data;
        r.claimed = true;
        Result memory a = s.result;
        uint64 S = a.volume;

        if (wrappedBase % S == 0) {
            uint64 unitScale = wrappedBase / S;
            r.fill = _fill(o, a);
            r.delivered = unitScale == 1 ? r.fill : FHE.mul(r.fill, unitScale);
        } else {
            euint64 start;
            euint64 end;
            if (FHE.isInitialized(o.start)) {
                start = o.start;
                end = o.end;
            } else {
                if (rationed(a, r.buy)) revert NotPrepared();
                (start, end) = _endpoints(o, a);
            }
            r.fill = FHE.sub(end, start);
            r.delivered = FHE.sub(_floorScale(end, wrappedBase, S), _floorScale(start, wrappedBase, S));
        }

        r.payment = FHE.mul(r.fill, s.prices[a.k]);
        r.refund = FHE.sub(r.escrow, r.payment);
        r.baseDebt = _send(base, r.owner, r.delivered);
        r.quoteDebt = _send(quote, r.owner, r.refund);
        _sync(o);
    }

    function refund(Order storage o, IConf token) external {
        Receipt storage r = o.data;
        r.claimed = true;
        euint64 z = FHE.asEuint64(0);
        r.fill = z;
        r.delivered = z;
        r.payment = z;
        r.refund = r.escrow;
        euint64 debt = _send(token, r.owner, r.refund);
        r.baseDebt = z;
        r.quoteDebt = debt;
        _sync(o);
    }

    function retry(Order storage o, IConf base, IConf quote, bool refundOnly) external {
        Receipt storage r = o.data;
        if (!refundOnly) r.baseDebt = _send(base, r.owner, r.baseDebt);
        r.quoteDebt = _send(quote, r.owner, r.quoteDebt);
        _sync(o);
    }

    function _send(IConf token, address owner, euint64 amount) private returns (euint64) {
        FHE.allowTransient(amount, address(token));
        euint64 actual = token.confidentialTransfer(owner, amount);
        return FHE.sub(amount, actual);
    }
}
