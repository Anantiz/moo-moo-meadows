// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

interface IToken {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
}

/// Invented for this simulation. A constant-product pool with a fixed fee, like Uniswap v2,
/// without liquidity shares, price oracles or flash swaps.
contract ToyPool {
    address public token0;
    address public token1;
    uint256 public feeBps;

    event Swap(address indexed sender, address tokenIn, uint256 amountIn, uint256 amountOut, address indexed to);

    function init(address token0_, address token1_, uint256 feeBps_) external {
        require(token0 == address(0), "already set up");
        token0 = token0_;
        token1 = token1_;
        feeBps = feeBps_;
    }

    function reserves() public view returns (uint256, uint256) {
        return (IToken(token0).balanceOf(address(this)), IToken(token1).balanceOf(address(this)));
    }

    function quote(address tokenIn, uint256 amountIn) public view returns (uint256) {
        (uint256 r0, uint256 r1) = reserves();
        (uint256 rIn, uint256 rOut) = tokenIn == token0 ? (r0, r1) : (r1, r0);
        uint256 withFee = amountIn * (10000 - feeBps);
        return (withFee * rOut) / (rIn * 10000 + withFee);
    }

    /// Sells an exact amount. Reverts if the pool cannot give at least `minOut`.
    function swap(address tokenIn, uint256 amountIn, uint256 minOut, address to) external returns (uint256 out) {
        require(tokenIn == token0 || tokenIn == token1, "unknown token");
        out = quote(tokenIn, amountIn);
        require(out >= minOut, "pool: price moved");
        IToken(tokenIn).transferFrom(msg.sender, address(this), amountIn);
        IToken(tokenIn == token0 ? token1 : token0).transfer(to, out);
        emit Swap(msg.sender, tokenIn, amountIn, out, to);
    }
}
