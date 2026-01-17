interface Guess {
  id: number;
  session_id: number;
  user_id: string;
  username: string;
  guess: number;
  guessed_at: string;
}

interface WinnerResult {
  winner: Guess | null;
  difference: number;
  allResults: {
    userId: string;
    username: string;
    guess: number;
    difference: number;
  }[];
}

export function calculateWinner(guesses: Guess[], actualScore: number): WinnerResult {
  if (guesses.length === 0) {
    return { winner: null, difference: 0, allResults: [] };
  }

  // Calculate difference for each guess
  const results = guesses.map(g => ({
    ...g,
    difference: Math.abs(g.guess - actualScore)
  }));

  // Sort by difference (ascending), then by guessed_at (ascending) for tiebreaker
  results.sort((a, b) => {
    if (a.difference !== b.difference) {
      return a.difference - b.difference;
    }
    // First guess wins ties
    return new Date(a.guessed_at).getTime() - new Date(b.guessed_at).getTime();
  });

  const winner = results[0];

  return {
    winner: guesses.find(g => g.id === winner.id) || null,
    difference: winner.difference,
    allResults: results.map(r => ({
      userId: r.user_id,
      username: r.username,
      guess: r.guess,
      difference: r.difference
    }))
  };
}
