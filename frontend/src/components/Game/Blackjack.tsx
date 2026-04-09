import { useState } from 'react';
import './Blackjack.scss';

type Card = {
  suit: string;
  value: string;
  points: number;
};

const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
const VALUES = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const value of VALUES) {
      let points = parseInt(value, 10);
      if (['J', 'Q', 'K'].includes(value)) points = 10;
      if (value === 'A') points = 11;
      deck.push({ suit, value, points });
    }
  }
  return deck.sort(() => Math.random() - 0.5);
}

function calculateScore(hand: Card[]): number {
  let score = 0;
  let aces = 0;
  for (const card of hand) {
    score += card.points;
    if (card.value === 'A') aces += 1;
  }
  while (score > 21 && aces > 0) {
    score -= 10;
    aces--;
  }
  return score;
}

export default function Blackjack({
  totalMoney, setTotalMoney, syncMoney, getHeaders, onClose
}: any) {
  const [betPercent, setBetPercent] = useState(1);
  const [deck, setDeck] = useState<Card[]>([]);
  const [playerHand, setPlayerHand] = useState<Card[]>([]);
  const [dealerHand, setDealerHand] = useState<Card[]>([]);
  const [gameState, setGameState] = useState<'idle' | 'playing' | 'dealerTurn' | 'finished'>('idle');
  const [message, setMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const actualBetAmount = Math.floor(totalMoney * (betPercent / 100));

  async function handleFinish(status: string, finalMessage: string) {
    setIsBusy(true);
    setGameState('finished');
    setMessage(finalMessage);
    
    let payout = 0;
    if (status === 'win') payout = actualBetAmount * 2;
    if (status === 'blackjack') payout = Math.floor(actualBetAmount * 2.5);
    if (status === 'push') payout = actualBetAmount;

    await syncMoney();
    
    try {
      const res = await fetch('https://buffalobn.hu/api/user/blackjack/finish', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ bet_amount: actualBetAmount, payout }),
      });
      if (res.ok) {
        const data = await res.json();
        setTotalMoney(data.new_balance);
      } else {
        setTotalMoney((prev: number) => prev - actualBetAmount + payout);
      }
    } catch {
      setTotalMoney((prev: number) => prev - actualBetAmount + payout);
    }
    setIsBusy(false);
  }

  function deal() {
    if (actualBetAmount <= 0) {
      alert("Bet amount must be greater than zero.");
      return;
    }
    if (actualBetAmount > totalMoney) {
      alert("Insufficient funds.");
      return;
    }
    
    const newDeck = createDeck();
    const pHand = [newDeck.pop()!, newDeck.pop()!];
    const dHand = [newDeck.pop()!, newDeck.pop()!];
    
    setDeck(newDeck);
    setPlayerHand(pHand);
    setDealerHand(dHand);
    setMessage('');
    
    const pScore = calculateScore(pHand);
    const dScore = calculateScore(dHand);
    
    if (pScore === 21) {
      if (dScore === 21) {
        handleFinish('push', 'Push! Both have Blackjack.');
      } else {
        handleFinish('blackjack', 'Blackjack! You win 3:2!');
      }
    } else {
      setGameState('playing');
    }
  }

  function hit() {
    if (gameState !== 'playing' || isBusy) return;
    const newDeck = [...deck];
    const newHand = [...playerHand, newDeck.pop()!];
    setDeck(newDeck);
    setPlayerHand(newHand);
    
    if (calculateScore(newHand) > 21) {
      handleFinish('lose', 'Bust! You lose.');
    }
  }

  function stand() {
    if (gameState !== 'playing' || isBusy) return;
    setGameState('dealerTurn');
    
    const currentDealerHand = [...dealerHand];
    let dScore = calculateScore(currentDealerHand);
    const newDeck = [...deck];
    
    while (dScore < 17) {
      currentDealerHand.push(newDeck.pop()!);
      dScore = calculateScore(currentDealerHand);
    }
    setDealerHand(currentDealerHand);
    setDeck(newDeck);
    
    const pScore = calculateScore(playerHand);
    
    if (dScore > 21) {
      handleFinish('win', 'Dealer Busts! You win!');
    } else if (dScore > pScore) {
      handleFinish('lose', 'Dealer wins.');
    } else if (dScore < pScore) {
      handleFinish('win', 'You win!');
    } else {
      handleFinish('push', 'Push! It is a tie.');
    }
  }

  const renderCard = (c: Card, hidden: boolean = false) => {
    if (hidden) {
      return (
        <div className="card hidden-card">
          <div className="card-back-pattern"></div>
        </div>
      );
    }
    const isRed = c.suit === 'hearts' || c.suit === 'diamonds';
    const suitMap: Record<string, string> = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' };
    const suitSymbol = suitMap[c.suit];
    
    return (
      <div className={`card ${isRed ? 'red' : 'black'}`}>
        <div className="card-top">
          <span className="card-value">{c.value}</span>
          <span className="card-suit">{suitSymbol}</span>
        </div>
        <div className="card-center">
          <span className="card-suit-large">{suitSymbol}</span>
        </div>
        <div className="card-bottom">
          <span className="card-value">{c.value}</span>
          <span className="card-suit">{suitSymbol}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="blackjack-overlay" onClick={onClose}>
      <div className="blackjack-panel slots-panel" onClick={e => e.stopPropagation()}>
        <h2>Blackjack</h2>
        {gameState === 'idle' ? (
          <div>
            <div className="bj-bet-input">
                <label className="roulette-label">Bet Amount: {betPercent}% (฿{new Intl.NumberFormat('en-US').format(actualBetAmount)})</label>
                <div style={{ padding: '20px 0' }}>
                  <input className="western-slider" type="range" min="1" max="100" step="1" value={betPercent} onChange={e => setBetPercent(Number(e.target.value))} />
                </div>
            </div>
            <div className="roulette-actions">
              <button className="roulette-spin-btn" onClick={deal}>Deal</button>
              <button className="close-btn" onClick={onClose}>Close</button>
            </div>
          </div>
        ) : (
          <div>
            <h3>Dealer: {gameState === 'playing' ? '?' : calculateScore(dealerHand)}</h3>
            <div className="cards">
              {dealerHand.map((c, i) => (
                <div key={i}>{renderCard(c, i === 1 && gameState === 'playing')}</div>
              ))}
            </div>
            
            {message && <h3 style={{ color: '#ffd700', padding: '10px 0' }}>{message}</h3>}
            
            <h3>You: {calculateScore(playerHand)}</h3>
            <div className="cards">
              {playerHand.map((c, i) => (
                <div key={i}>{renderCard(c)}</div>
              ))}
            </div>
            
            {gameState === 'playing' ? (
              <div className="roulette-actions">
                <button className="roulette-spin-btn" onClick={hit} disabled={isBusy}>Hit</button>
                <button className="close-btn" onClick={stand} disabled={isBusy}>Stand</button>
              </div>
            ) : (
              <div className="roulette-actions">
                <button className="roulette-spin-btn" onClick={() => setGameState('idle')} disabled={isBusy}>Play Again</button>
                <button className="close-btn" onClick={onClose} disabled={isBusy}>Close</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
