import type { TcpPhase } from "./engine";

export const TCP_REFERENCE_SOURCE = `// TCP Handshake & AIMD Congestion Control (0 deps)
export function handshake(client: Socket, server: Socket): void {
  server.recv("SYN");
  client.recv("SYN-ACK");
  server.recv("ACK"); // Connection ESTABLISHED
}

export function onRttTick(state: TcpState, lossDetected: boolean): void {
  if (lossDetected) {
    // Multiplicative Decrease: back off cleanly on congestion
    state.ssthresh = Math.max(2, Math.floor(state.cwnd / 2));
    state.cwnd = state.ssthresh;
    return;
  }

  if (state.cwnd < state.ssthresh) {
    // Exponential Slow Start until threshold
    state.cwnd *= 2;
  } else {
    // Additive Increase (+1 MSS per RTT)
    state.cwnd += 1;
  }
}`;

export const TCP_PHASE_LINES: Record<TcpPhase, { label: string; lines: number[] }> = {
  handshake: { label: "Step 1 · 3-Way Handshake", lines: [2, 3, 4, 5] },
  slowStart: { label: "Step 2 · Exponential Slow Start", lines: [16, 17, 18] },
  avoidance: { label: "Step 3 · Additive Increase (+1)", lines: [19, 20, 21] },
  loss: { label: "Step 4 · Multiplicative Decrease", lines: [9, 10, 11, 12, 13] },
};
