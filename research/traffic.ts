// Ensaio sintético de correlação temporal. O gerador é determinístico e não criptográfico.
type Event = { sender: number; receiver: number; sent: number; received: number };
const senders = 4;
const samples = 300;
const windows = [50, 100, 250, 500, 1000, 2000];
const frameBytes = 12466; // Envelope v3 em Base64 observado nos ensaios do projeto.

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function traffic(seed: number, interval: number, slot: number): Event[] {
  const next = random(seed);
  let sent = 0;
  return Array.from({ length: samples }, () => {
    sent += Math.max(1, Math.floor(next() * interval * 2));
    const sender = Math.floor(next() * senders);
    const receiver = Math.floor(next() * senders);
    const arrival = sent + 1 + Math.floor(next() * 100);
    const received = slot ? Math.ceil(arrival / slot) * slot : arrival;
    return { sender, receiver, sent, received };
  });
}

// O observador vê horários e pontas. A origem verdadeira só é usada na avaliação.
function score(events: Event[], window: number) {
  let correct = 0,
    wrong = 0,
    missed = 0;
  const sends = events.map(({ sender, sent }) => ({ sender, sent }));
  for (const event of events) {
    let candidate: (typeof sends)[number] | undefined;
    for (const send of sends) {
      const age = event.received - send.sent;
      if (age >= 0 && age <= window && (!candidate || send.sent > candidate.sent)) candidate = send;
    }
    if (!candidate) missed++;
    else if (candidate.sender === event.sender) correct++;
    else wrong++;
  }
  const fn = wrong + missed;
  const f1 = (2 * correct) / (2 * correct + wrong + fn || 1);
  return {
    correct,
    wrong,
    missed,
    f1,
    precision: correct / (correct + wrong || 1),
    falsePositiveRate: wrong / (events.length * (senders - 1)),
  };
}

export function experiment() {
  return [50, 200, 1000].flatMap((interval) =>
    [0, 1000].map((slot) => {
      const train = traffic(1729, interval, slot);
      const window = windows.reduce((best, w) =>
        score(train, w).f1 > score(train, best).f1 ? w : best,
      );
      const evaluation = traffic(2718, interval, slot);
      const delays = evaluation.map((e) => e.received - e.sent).sort((a, b) => a - b);
      return {
        intervalMs: interval,
        slotMs: slot,
        windowMs: window,
        ...score(evaluation, window),
        latencyMs: {
          p50: delays[Math.floor(delays.length * 0.5)],
          p95: delays[Math.floor(delays.length * 0.95)],
        },
        modeledBytes: samples * frameBytes,
      };
    }),
  );
}

if (import.meta.main) {
  console.log(
    JSON.stringify(
      {
        scope:
          "Modelo sintético de entrega em intervalos. Um quadro por mensagem, sem tráfego de cobertura.",
        seeds: { train: 1729, evaluation: 2718 },
        samples,
        senders,
        frameBytes,
        windows,
        results: experiment(),
      },
      null,
      2,
    ),
  );
}
