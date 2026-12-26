import { describe, it, expect } from 'vitest';
import { generateToken, verifyToken } from '../middleware/auth';

describe('Auth', () => {
  const testUser = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    email: 'test@example.com',
    name: 'Test User',
    role: 'fan' as const,
  };

  it('should generate a valid JWT token', () => {
    const token = generateToken(testUser);
    expect(token).toBeTruthy();
    expect(typeof token).toBe('string');
    expect(token.split('.')).toHaveLength(3); // JWT has 3 parts
  });

  it('should verify a valid token and return user data', () => {
    const token = generateToken(testUser);
    const decoded = verifyToken(token);
    expect(decoded).toBeTruthy();
    expect(decoded!.id).toBe(testUser.id);
    expect(decoded!.email).toBe(testUser.email);
    expect(decoded!.name).toBe(testUser.name);
    expect(decoded!.role).toBe(testUser.role);
  });

  it('should return null for invalid tokens', () => {
    expect(verifyToken('invalid-token')).toBeNull();
    expect(verifyToken('')).toBeNull();
    expect(verifyToken('a.b.c')).toBeNull();
  });

  it('should enforce role in token payload', () => {
    const adminUser = { ...testUser, role: 'admin' as const };
    const token = generateToken(adminUser);
    const decoded = verifyToken(token);
    expect(decoded!.role).toBe('admin');
  });
});

describe('Prediction Scoring', () => {
  function scorePrediction(predictedBucket: string, actualRuns: number): number {
    let correctBucket: string;
    if (actualRuns <= 5) correctBucket = '0-5';
    else if (actualRuns <= 10) correctBucket = '6-10';
    else correctBucket = '11+';

    const buckets = ['0-5', '6-10', '11+'];
    const predictedIdx = buckets.indexOf(predictedBucket);
    const correctIdx = buckets.indexOf(correctBucket);

    if (predictedBucket === correctBucket) return 10;
    if (Math.abs(predictedIdx - correctIdx) === 1) return 3;
    return 0;
  }

  it('should give 10 points for exact bucket match', () => {
    expect(scorePrediction('0-5', 3)).toBe(10);
    expect(scorePrediction('6-10', 8)).toBe(10);
    expect(scorePrediction('11+', 15)).toBe(10);
  });

  it('should give 3 points for adjacent bucket', () => {
    expect(scorePrediction('0-5', 7)).toBe(3);  // predicted 0-5, actual 6-10
    expect(scorePrediction('6-10', 4)).toBe(3);  // predicted 6-10, actual 0-5
    expect(scorePrediction('6-10', 12)).toBe(3); // predicted 6-10, actual 11+
    expect(scorePrediction('11+', 9)).toBe(3);   // predicted 11+, actual 6-10
  });

  it('should give 0 points for non-adjacent bucket', () => {
    expect(scorePrediction('0-5', 15)).toBe(0);  // predicted 0-5, actual 11+
    expect(scorePrediction('11+', 3)).toBe(0);   // predicted 11+, actual 0-5
  });

  it('should handle edge cases at bucket boundaries', () => {
    expect(scorePrediction('0-5', 5)).toBe(10);   // exactly 5
    expect(scorePrediction('0-5', 6)).toBe(3);    // exactly 6
    expect(scorePrediction('6-10', 10)).toBe(10);  // exactly 10
    expect(scorePrediction('6-10', 11)).toBe(3);   // exactly 11
    expect(scorePrediction('0-5', 0)).toBe(10);    // zero runs
  });
});

describe('Cricket Scoring', () => {
  it('should correctly count overs from legal balls', () => {
    const computeOvers = (legalBalls: number): string => {
      return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
    };

    expect(computeOvers(0)).toBe('0.0');
    expect(computeOvers(1)).toBe('0.1');
    expect(computeOvers(6)).toBe('1.0');
    expect(computeOvers(7)).toBe('1.1');
    expect(computeOvers(120)).toBe('20.0'); // Full T20 innings
    expect(computeOvers(119)).toBe('19.5'); // Last ball of T20
  });

  it('should correctly compute run rate', () => {
    const computeRunRate = (runs: number, legalBalls: number): string => {
      if (legalBalls === 0) return '0.00';
      return ((runs / legalBalls) * 6).toFixed(2);
    };

    expect(computeRunRate(0, 0)).toBe('0.00');
    expect(computeRunRate(6, 6)).toBe('6.00');  // 1 run per ball
    expect(computeRunRate(36, 6)).toBe('36.00'); // All sixes in an over
    expect(computeRunRate(120, 120)).toBe('6.00'); // 6 rpo over full innings
  });
});
