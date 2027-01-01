export const firstcallFactoryAbi = [
  {
    type: "function",
    name: "launcherCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "quoteCreationFee",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "launchers",
    stateMutability: "view",
    inputs: [{ name: "index", type: "uint256" }],
    outputs: [{ name: "", type: "address" }],
  },
] as const;

export const firstcallLauncherAbi = [
  {
    type: "function",
    name: "batchState",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "orderCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "closeAt",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "clearingPriceWei",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "raisedWei",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "poolTokenWei",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "launchedToken",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "launchedPool",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "wrappedToken",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "lockedSalt",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function",
    name: "creator",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "info",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint64" }],
    outputs: [
      { name: "state", type: "uint8" },
      { name: "closeAt", type: "uint64" },
      { name: "source", type: "uint64" },
      { name: "ladderId", type: "bytes32" },
      { name: "phase", type: "uint8" },
      { name: "cursor", type: "uint8" },
    ],
  },
  {
    type: "function",
    name: "result",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint64" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "ok", type: "bool" },
          { name: "k", type: "uint8" },
          { name: "volume", type: "uint64" },
          { name: "buyersRationed", type: "bool" },
          { name: "priority", type: "uint64" },
          { name: "level", type: "uint64" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "receipt",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "owner", type: "address" },
          { name: "batch", type: "uint64" },
          { name: "buy", type: "bool" },
          { name: "claimed", type: "bool" },
          { name: "limit", type: "bytes32" },
          { name: "requested", type: "bytes32" },
          { name: "q", type: "bytes32" },
          { name: "need", type: "bytes32" },
          { name: "escrow", type: "bytes32" },
          { name: "fill", type: "bytes32" },
          { name: "delivered", type: "bytes32" },
          { name: "payment", type: "bytes32" },
          { name: "refund", type: "bytes32" },
          { name: "baseDebt", type: "bytes32" },
          { name: "quoteDebt", type: "bytes32" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "submitBuy",
    stateMutability: "payable",
    inputs: [
      { name: "ladderId", type: "bytes32" },
      { name: "maxBatchId", type: "uint64" },
      { name: "q", type: "bytes32" },
      { name: "limit", type: "bytes32" },
      { name: "proof", type: "bytes" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "claim",
    stateMutability: "nonpayable",
    inputs: [{ name: "ids", type: "uint256[]" }],
    outputs: [],
  },
] as const;

export const firstcallTokenAbi = [
  {
    type: "function",
    name: "buyTaxRate",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint16" }],
  },
  {
    type: "function",
    name: "sellTaxRate",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint16" }],
  },
] as const;

export const firstcallTestUsdAbi = [
  {
    type: "function",
    name: "mint",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
] as const;

export const firstcallCUsdAbi = [
  {
    type: "function",
    name: "isOperator",
    stateMutability: "view",
    inputs: [
      { name: "holder", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "wrap",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function",
    name: "setOperator",
    stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "until", type: "uint48" },
    ],
    outputs: [],
  },
] as const;
