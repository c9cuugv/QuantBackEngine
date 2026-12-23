'use client';

import { useState, useEffect, useCallback } from 'react';
import { Brain, TrendingUp, TrendingDown, Loader2, RefreshCw } from 'lucide-react';

interface Importance { name: string; weight: number; importance: number; }
interface Fold { testStart: number; testEnd: number; size: number; accuracy: number; month?: string | null; }

type Mode = 'holdout' | 'walkforward';

interface MLResult {
    symbol: string;
    strategy: string;
    mode: Mode;
    trainSamples: number;
    testSamples: number;
    trainAccuracy: number;
    testAccuracy: number;
    ruleBasedAccuracy: number;
    mlEdge: number;
    alwaysUpAccuracy: number;
    edgeVsAlwaysUp: number;
    currentPrediction: { prob: number; label: number } | null;
    importances: Importance[];
    folds?: Fold[];
}

interface Props {
    symbol: string;
    strategy: string;
    parameters: Record<string, number>;
    strategyName: string;
}

function pct(n: number) { return (n * 100).toFixed(1) + '%'; }

// Bar height for a monthly accuracy, scaled to the 30%-70% band so small differences show.
function foldHeight(acc: number) { return Math.max(4, Math.min(100, ((acc - 0.3) / 0.4) * 100)); }

export default function MLPredictor({ symbol, strategy, parameters, strategyName }: Props) {
    const [result, setResult] = useState<MLResult | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [mode, setMode] = useState<Mode>('holdout');

    const run = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/v1/ml/predict', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ symbol, strategy, parameters, mode }),
            });
            if (!res.ok) { const d = await res.json(); throw new Error(d.message); }
            setResult(await res.json());
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed');
        } finally {
            setLoading(false);
        }
    }, [symbol, strategy, parameters, mode]);

    // Auto-run when symbol/strategy changes
    useEffect(() => { run(); }, [run]);

    const pred = result?.currentPrediction;
    const predUp = pred && pred.label === 1;
    const mlWins = result && result.mlEdge > 0.005;

    return (
        <section className="card p-6 animate-fade-in">
            <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-3">
                    <Brain className="w-5 h-5 text-accent-primary" />
                    <h2 className="text-lg font-semibold">ML Predictor</h2>
                    <span className="text-xs text-gray-500 bg-dark-700 px-2 py-0.5 rounded-full">logistic regression</span>
                </div>
                <div className="flex items-center gap-3">
                    <div className="flex rounded-full bg-dark-700 p-0.5 text-xs">
                        {(['holdout', 'walkforward'] as Mode[]).map(m => (
                            <button
                                key={m}
                                onClick={() => setMode(m)}
                                disabled={loading}
                                className={`px-3 py-1 rounded-full transition-colors ${
                                    mode === m ? 'bg-accent-primary text-white' : 'text-gray-400 hover:text-white'
                                }`}
                            >
                                {m === 'holdout' ? 'Holdout' : 'Walk-Forward'}
                            </button>
                        ))}
                    </div>
                    <button onClick={run} disabled={loading} className="text-gray-500 hover:text-white transition-colors">
                        <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                </div>
            </div>

            {loading && !result ? (
                <div className="flex items-center justify-center py-10 text-gray-500 gap-2">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Training on 3 years of {symbol} data...
                </div>
            ) : error ? (
                <p className="text-accent-danger text-sm py-4">{error}</p>
            ) : result ? (
                <>
                    {/* Current prediction */}
                    {pred && (
                        <div className={`rounded-xl border p-4 mb-6 flex items-center justify-between ${
                            predUp
                                ? 'bg-accent-success/5 border-accent-success/20'
                                : 'bg-accent-danger/5 border-accent-danger/20'
                        }`}>
                            <div className="flex items-center gap-3">
                                {predUp
                                    ? <TrendingUp className="w-6 h-6 text-accent-success" />
                                    : <TrendingDown className="w-6 h-6 text-accent-danger" />}
                                <div>
                                    <p className={`text-lg font-bold ${predUp ? 'text-accent-success' : 'text-accent-danger'}`}>
                                        {predUp ? 'BULLISH' : 'BEARISH'} — {pct(predUp ? pred.prob : 1 - pred.prob)} confidence
                                    </p>
                                    <p className="text-xs text-gray-500">{symbol} next-day directional prediction</p>
                                </div>
                            </div>
                            {/* Probability bar */}
                            <div className="hidden md:block w-32">
                                <div className="h-2 bg-dark-600 rounded-full overflow-hidden">
                                    <div
                                        className={`h-full rounded-full transition-all ${predUp ? 'bg-accent-success' : 'bg-accent-danger'}`}
                                        style={{ width: `${pred.prob * 100}%` }}
                                    />
                                </div>
                                <div className="flex justify-between text-xs text-gray-600 mt-1">
                                    <span>Bear</span><span>Bull</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Accuracy comparison */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                        <div className="bg-dark-700 rounded-xl p-4">
                            <p className="text-xs text-gray-500 mb-1">ML Test Accuracy</p>
                            <p className="text-2xl font-bold text-white">{pct(result.testAccuracy)}</p>
                            <p className="text-xs text-gray-600 mt-1">
                                {result.testSamples} test days
                                {result.mode === 'walkforward' && result.folds ? ` · ${result.folds.length} monthly retrains` : ''}
                            </p>
                            <p className="text-xs text-gray-500 mt-1" title="Accuracy of always predicting up on the same test days">
                                Always up: {pct(result.alwaysUpAccuracy)} ·{' '}
                                <span className={result.edgeVsAlwaysUp > 0 ? 'text-accent-success' : 'text-accent-danger'}>
                                    {result.edgeVsAlwaysUp > 0 ? 'beats it by ' : 'trails it by '}{pct(Math.abs(result.edgeVsAlwaysUp))}
                                </span>
                            </p>
                        </div>
                        <div className="bg-dark-700 rounded-xl p-4">
                            <p className="text-xs text-gray-500 mb-1">{strategyName} Accuracy</p>
                            <p className="text-2xl font-bold text-white">
                                {result.ruleBasedAccuracy > 0 ? pct(result.ruleBasedAccuracy) : 'No signals'}
                            </p>
                            <p className="text-xs text-gray-600 mt-1">same test period</p>
                        </div>
                        <div className={`rounded-xl p-4 border ${
                            mlWins
                                ? 'bg-accent-success/5 border-accent-success/20'
                                : 'bg-accent-danger/5 border-accent-danger/20'
                        }`}>
                            <p className="text-xs text-gray-500 mb-1">ML Edge</p>
                            <p className={`text-2xl font-bold ${mlWins ? 'text-accent-success' : 'text-accent-danger'}`}>
                                {result.mlEdge >= 0 ? '+' : ''}{pct(result.mlEdge)}
                            </p>
                            <p className="text-xs text-gray-600 mt-1">{mlWins ? 'ML wins' : 'rule-based wins'}</p>
                        </div>
                    </div>

                    {/* Overfitting check */}
                    <div className="flex items-center gap-3 mb-6 text-xs text-gray-500">
                        <span>Train accuracy: <span className="text-white">{pct(result.trainAccuracy)}</span></span>
                        <span>·</span>
                        <span>Overfit gap: <span className={Math.abs(result.trainAccuracy - result.testAccuracy) > 0.05 ? 'text-yellow-500' : 'text-accent-success'}>
                            {pct(Math.abs(result.trainAccuracy - result.testAccuracy))}
                        </span></span>
                        <span>·</span>
                        <span>Trained on {result.trainSamples} samples</span>
                    </div>

                    {/* Walk-forward: accuracy for each monthly retrain */}
                    {result.mode === 'walkforward' && result.folds && result.folds.length > 0 && (
                        <div className="mb-6">
                            <p className="text-xs text-gray-500 uppercase tracking-wider mb-3">Accuracy by Month</p>
                            <div className="relative h-24 flex items-end gap-1">
                                <div
                                    className="absolute left-0 right-0 border-t border-dashed border-gray-600"
                                    style={{ bottom: `${foldHeight(0.5)}%` }}
                                    title="50% (coin flip)"
                                />
                                {result.folds.map((f, i) => (
                                    <div
                                        key={f.testStart}
                                        className={`flex-1 rounded-t ${f.accuracy >= 0.5 ? 'bg-accent-success/70' : 'bg-accent-danger/70'}`}
                                        style={{ height: `${foldHeight(f.accuracy)}%` }}
                                        title={`${f.month ?? `Month ${i + 1}`}: ${pct(f.accuracy)} over ${f.size} days`}
                                    />
                                ))}
                            </div>
                            <div className="flex justify-between text-xs text-gray-600 mt-1">
                                <span>{result.folds[0].month ?? 'first month'}</span>
                                <span>dashed line = 50%</span>
                                <span>{result.folds[result.folds.length - 1].month ?? 'latest month'}</span>
                            </div>
                        </div>
                    )}

                    {/* Feature importances */}
                    <p className="text-xs text-gray-500 uppercase tracking-wider mb-3">Feature Importances</p>
                    <div className="space-y-2">
                        {result.importances.map(f => (
                            <div key={f.name} className="flex items-center gap-3">
                                <span className="text-xs font-mono text-gray-400 w-20 shrink-0">{f.name}</span>
                                <div className="flex-1 h-2 bg-dark-600 rounded-full overflow-hidden">
                                    <div
                                        className={`h-full rounded-full ${f.weight >= 0 ? 'bg-accent-success' : 'bg-accent-danger'}`}
                                        style={{ width: `${f.importance * 100}%` }}
                                    />
                                </div>
                                <span className={`text-xs font-mono w-12 text-right ${f.weight >= 0 ? 'text-accent-success' : 'text-accent-danger'}`}>
                                    {f.weight >= 0 ? '+' : ''}{f.weight.toFixed(3)}
                                </span>
                            </div>
                        ))}
                    </div>
                    <p className="text-xs text-gray-600 mt-3">
                        Green = bullish signal · Red = bearish signal · Bar length = relative importance
                    </p>
                </>
            ) : null}
        </section>
    );
}
