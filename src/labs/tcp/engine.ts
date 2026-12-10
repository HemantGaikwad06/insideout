export type TcpPhase = "handshake" | "slowStart" | "avoidance" | "loss";

export interface TcpRound {
  rtt: number;
  cwnd: number;
  ssthresh: number;
  dropped: number;
  mode: "Slow Start" | "Congestion Avoidance" | "Loss Backoff";
}

export interface TcpSimulation {
  rounds: TcpRound[];
  totalDropped: number;
  maxCwnd: number;
  lastPhase: TcpPhase;
}

export function simulateTcpAimd(
  linkCapacity: number,
  numRtts: number,
  noDecreaseBug: boolean,
  customBackoff?: (cwnd: number, ssthresh: number) => number,
): TcpSimulation {
  let cwnd = 1;
  let ssthresh = Math.max(4, Math.floor(linkCapacity * 0.75));
  let totalDropped = 0;
  let maxCwnd = cwnd;
  let lastPhase: TcpPhase = "slowStart";
  const rounds: TcpRound[] = [];

  for (let rtt = 1; rtt <= numRtts; rtt++) {
    const dropped = Math.max(0, cwnd - linkCapacity);
    totalDropped += dropped;
    maxCwnd = Math.max(maxCwnd, cwnd);

    if (dropped > 0) {
      rounds.push({ rtt, cwnd, ssthresh, dropped, mode: "Loss Backoff" });
      lastPhase = "loss";
      if (customBackoff) {
        ssthresh = Math.max(2, Math.floor(cwnd / 2));
        cwnd = Math.max(1, Math.floor(customBackoff(cwnd, ssthresh)));
      } else if (noDecreaseBug) {
        // BUG: ignores packet loss and keeps growing cwnd!
        cwnd += 1;
      } else {
        ssthresh = Math.max(2, Math.floor(cwnd / 2));
        cwnd = ssthresh;
      }
    } else if (cwnd < ssthresh) {
      rounds.push({ rtt, cwnd, ssthresh, dropped: 0, mode: "Slow Start" });
      lastPhase = "slowStart";
      cwnd = cwnd * 2;
    } else {
      rounds.push({ rtt, cwnd, ssthresh, dropped: 0, mode: "Congestion Avoidance" });
      lastPhase = "avoidance";
      cwnd += 1;
    }
  }

  return { rounds, totalDropped, maxCwnd, lastPhase };
}
