// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PriceFeed
/// @notice Testnet stand-in for a Chainlink aggregator. It exposes the same read interface
///         (`latestRoundData`, `decimals`) and emits the same `AnswerUpdated` event that Chainlink's
///         AggregatorInterface emits, so a subscriber written against this feed works against a real one.
/// @dev On a testnet nobody runs a real feed for our assets, so the operator posts answers. That is the
///      only mocked component in Second Opinion: pools, markets and the reactive loop are all real.
contract PriceFeed {
    /// @dev Identical to Chainlink's `AggregatorInterface.AnswerUpdated`.
    event AnswerUpdated(int256 indexed current, uint256 indexed roundId, uint256 updatedAt);

    error NotOperator();
    error NonPositiveAnswer();

    uint8 public immutable decimals;
    string public description;
    address public operator;

    uint80 internal _roundId;
    int256 internal _answer;
    uint256 internal _updatedAt;

    constructor(uint8 decimals_, string memory description_, int256 initialAnswer_) {
        decimals = decimals_;
        description = description_;
        operator = msg.sender;
        _post(initialAnswer_);
    }

    function transferOperator(address operator_) external {
        if (msg.sender != operator) revert NotOperator();
        operator = operator_;
    }

    /// @notice Posts a new answer, exactly as an oracle node round would.
    function postAnswer(int256 answer_) external {
        if (msg.sender != operator) revert NotOperator();
        _post(answer_);
    }

    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        return (_roundId, _answer, _updatedAt, _updatedAt, _roundId);
    }

    function latestAnswer() external view returns (int256) {
        return _answer;
    }

    function _post(int256 answer_) internal {
        if (answer_ <= 0) revert NonPositiveAnswer();
        _roundId += 1;
        _answer = answer_;
        _updatedAt = block.timestamp;
        emit AnswerUpdated(answer_, _roundId, block.timestamp);
    }
}
