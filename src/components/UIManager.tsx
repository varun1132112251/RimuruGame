import React, { useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Droplets,
  Flame,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Shield,
  Sparkles,
  Swords,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type { GameManager } from '../game/GameManager';
import type { GraphicsQuality, UISnapshot } from '../game/types';

interface UIManagerProps {
  snapshot: UISnapshot;
  managerRef: React.RefObject<GameManager | null>;
}

/**
 * Custom crisp SVG Rimuru Slime circular avatar matching the RPG HUD aesthetic.
 */
function RimuruAvatar() {
  return (
    <div className="relative w-14 h-14 rounded-full bg-[#0b192e] border-2 border-sky-400/75 shadow-lg flex items-center justify-center shrink-0 overflow-hidden">
      <svg viewBox="0 0 64 64" className="w-12 h-12" aria-label="Rimuru avatar">
        <defs>
          <radialGradient id="rimuruGrad" cx="38%" cy="32%" r="65%">
            <stop offset="0%" stopColor="#bae6fd" />
            <stop offset="48%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#0284c7" />
          </radialGradient>
        </defs>
        <ellipse cx="32" cy="51" rx="20" ry="5" fill="rgba(2,12,28,0.5)" />
        <path
          d="M11 43 C11 26, 20 15, 32 15 C44 15, 53 26, 53 43 C53 50, 44 52, 32 52 C20 52, 11 50, 11 43 Z"
          fill="url(#rimuruGrad)"
          stroke="#e0f2fe"
          strokeOpacity="0.65"
          strokeWidth="1.5"
        />
        <ellipse
          cx="23"
          cy="25"
          rx="5.5"
          ry="2.6"
          transform="rotate(-24 23 25)"
          fill="#ffffff"
          fillOpacity="0.65"
        />
        <path
          d="M20 37 Q24 34 28 37"
          stroke="#0c2647"
          strokeWidth="2.3"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M36 37 Q40 34 44 37"
          stroke="#0c2647"
          strokeWidth="2.3"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    </div>
  );
}

/**
 * Crisp custom SVG spider-web icon for the Web Shooter (R) ability slot and Level 3 menus.
 */
function WebIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" strokeOpacity="0.65" />
      <circle cx="12" cy="12" r="5" strokeOpacity="0.85" />
      <line x1="12" y1="2.5" x2="12" y2="21.5" />
      <line x1="2.5" y1="12" x2="21.5" y2="12" />
      <line x1="5.2" y1="5.2" x2="18.8" y2="18.8" />
      <line x1="18.8" y1="5.2" x2="5.2" y2="18.8" />
    </svg>
  );
}

interface SettingsPanelProps {
  snapshot: UISnapshot;
  managerRef: React.RefObject<GameManager | null>;
  onClose: () => void;
}

function SettingsPanel({ snapshot, managerRef, onClose }: SettingsPanelProps) {
  const { musicVolume, sfxVolume, graphicsQuality } = snapshot.settings;

  const qualities: Array<{ value: GraphicsQuality; label: string }> = [
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' },
  ];

  return (
    <div className="w-full max-w-md rounded-xl bg-[#0a1324]/95 border border-sky-400/25 p-6 shadow-2xl text-slate-100">
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-display text-xl font-bold tracking-wide text-sky-100">
          Settings
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          aria-label="Close settings"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="space-y-6">
        <div>
          <div className="flex items-center justify-between text-sm mb-2">
            <span className="flex items-center gap-2 text-slate-200 font-medium">
              <Volume2 className="w-4 h-4 text-sky-400" />
              Music &amp; Cave Ambience
            </span>
            <span className="font-mono-nums text-xs text-sky-300">
              {Math.round(musicVolume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(musicVolume * 100)}
            onChange={(e) =>
              managerRef.current?.updateSettings({
                musicVolume: Number(e.target.value) / 100,
              })
            }
            className="w-full rpg-slider"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-sm mb-2">
            <span className="flex items-center gap-2 text-slate-200 font-medium">
              <Volume2 className="w-4 h-4 text-amber-400" />
              Sound Effects
            </span>
            <span className="font-mono-nums text-xs text-amber-300">
              {Math.round(sfxVolume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(sfxVolume * 100)}
            onChange={(e) =>
              managerRef.current?.updateSettings({
                sfxVolume: Number(e.target.value) / 100,
              })
            }
            className="w-full rpg-slider"
          />
        </div>

        <div>
          <div className="text-sm text-slate-200 font-medium mb-2.5">
            Graphics Quality
          </div>
          <div className="grid grid-cols-3 gap-2">
            {qualities.map((q) => {
              const active = graphicsQuality === q.value;
              return (
                <button
                  key={q.value}
                  type="button"
                  onClick={() =>
                    managerRef.current?.updateSettings({ graphicsQuality: q.value })
                  }
                  className={`py-2 px-3 rounded-lg text-sm font-medium border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                      : 'bg-slate-900/80 border-slate-700/80 text-slate-400 hover:text-slate-200 hover:border-slate-500'
                  }`}
                >
                  {q.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-7 pt-5 border-t border-slate-800 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors"
        >
          Done
        </button>
      </div>
    </div>
  );
}

/**
 * Modular Fantasy RPG UIManager for Windows desktop screens.
 * Shared across Level 1 (Cave Awakening) and Level 2 (Poison Serpent's Den).
 * Uses solid/translucent rgba surfaces (zero backdrop-blur over WebGL) for smooth frame pacing.
 */
export function UIManager({ snapshot, managerRef }: UIManagerProps) {
  const [showSettings, setShowSettings] = useState(false);
  const [showNewGameConfirmation, setShowNewGameConfirmation] = useState(false);

  const hpPct = Math.max(0, Math.min(100, (snapshot.hp / snapshot.maxHp) * 100));
  const mpPct = Math.max(0, Math.min(100, (snapshot.mp / snapshot.maxMp) * 100));
  const basicAttack = snapshot.abilities.basic_attack;
  const fireball = snapshot.abilities.fire_power;
  const poisonPower = snapshot.abilities.poison_power;
  const webShooter = snapshot.abilities.web_shooter;
  const shieldSkill = snapshot.abilities.shield_skill;

  const basicCdRatio =
    basicAttack.cooldown > 0
      ? basicAttack.cooldownRemaining / basicAttack.cooldown
      : 0;
  const fireballCdRatio =
    fireball.cooldown > 0 ? fireball.cooldownRemaining / fireball.cooldown : 0;
  const poisonCdRatio =
    poisonPower.cooldown > 0
      ? poisonPower.cooldownRemaining / poisonPower.cooldown
      : 0;
  const webCdRatio =
    webShooter.cooldown > 0
      ? webShooter.cooldownRemaining / webShooter.cooldown
      : 0;
  const shieldCdRatio =
    shieldSkill.cooldown > 0
      ? shieldSkill.cooldownRemaining / shieldSkill.cooldown
      : 0;

  const showFireSlot = fireball.unlocked;
  const showPoisonSlot = poisonPower.unlocked;
  const showWebSlot = webShooter.unlocked;
  const showShieldSlot = shieldSkill.unlocked;
  const isLevel2 = snapshot.levelId === 2;
  const isLevel3 = snapshot.levelId === 3;
  const isLevel4 = snapshot.levelId === 4;
  const isLevel5 = snapshot.levelId === 5;
  const useUpperCenterBossBar = isLevel3 || isLevel4 || isLevel5;
  const unlockedShieldThisLevel =
    snapshot.unlockedAbilityThisLevel === 'shield_skill' ||
    (isLevel4 && snapshot.unlockedAbilityThisLevel === null);
  const unlockedWebThisLevel =
    snapshot.unlockedAbilityThisLevel === 'web_shooter' ||
    (isLevel3 && snapshot.unlockedAbilityThisLevel === null);
  const unlockedPoisonThisLevel =
    snapshot.unlockedAbilityThisLevel === 'poison_power' ||
    (isLevel2 && snapshot.unlockedAbilityThisLevel === null);

  if (snapshot.webglError) {
    return (
      <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060c18] p-6">
        <div className="max-w-md rounded-xl bg-[#0d182b] border border-sky-500/30 p-7 text-center">
          <h1 className="font-display text-2xl font-bold text-sky-100 mb-3">
            3D Rendering Unavailable
          </h1>
          <p className="text-slate-300 text-sm leading-relaxed">
            {snapshot.webglError} Please ensure hardware acceleration or WebGL is
            enabled in your desktop browser.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* ===================================================================
          IN-GAME RPG HUD (ACTIVE DURING PLAYING & ABILITY_UNLOCK)
         =================================================================== */}
      {(snapshot.screen === 'PLAYING' || snapshot.screen === 'ABILITY_UNLOCK') && (
        <>
          {/* TOP LEFT: Player Status + Mission Panel */}
          <div className="absolute top-5 left-5 flex flex-col gap-3.5 max-w-xs">
            {/* Player Status Card */}
            <div className="flex items-center gap-3.5 rounded-xl bg-[#081224]/88 border border-sky-400/30 px-4 py-3 shadow-xl">
              <RimuruAvatar />
              <div className="min-w-[188px] flex-1">
                <div className="flex items-baseline justify-between gap-3 mb-1.5">
                  <span className="font-semibold text-[15px] text-white tracking-tight whitespace-nowrap">
                    {snapshot.playerName}
                  </span>
                  <span className="font-mono-nums text-xs font-semibold text-sky-300 whitespace-nowrap">
                    Lv. {snapshot.playerLevel}
                  </span>
                </div>

                {/* HP Bar */}
                <div className="mb-1.5">
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <span className="font-semibold text-emerald-300 tracking-wide">
                      HP
                    </span>
                    <span className="font-mono-nums text-slate-200">
                      {snapshot.hp}/{snapshot.maxHp}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-900/95 border border-slate-700/80 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-150"
                      style={{
                        width: `${hpPct}%`,
                        background:
                          hpPct > 30
                            ? 'linear-gradient(90deg, #16a34a 0%, #4ade80 100%)'
                            : 'linear-gradient(90deg, #b91c1c 0%, #f87171 100%)',
                      }}
                    />
                  </div>
                </div>

                {/* MP Bar */}
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <span className="font-semibold text-sky-300 tracking-wide">
                      MP
                    </span>
                    <span className="font-mono-nums text-slate-200">
                      {snapshot.mp}/{snapshot.maxMp}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-900/95 border border-slate-700/80 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-150"
                      style={{
                        width: `${mpPct}%`,
                        background:
                          'linear-gradient(90deg, #0284c7 0%, #38bdf8 100%)',
                      }}
                    />
                  </div>
                </div>

                {snapshot.playerSlowed && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-violet-300">
                    <WebIcon className="w-3.5 h-3.5 text-violet-300" />
                    <span>Webbed · Slowed</span>
                  </div>
                )}

                {snapshot.shieldActive && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300 font-mono-nums">
                    <Shield className="w-3.5 h-3.5 text-cyan-300" />
                    <span>
                      Shield Active · {snapshot.shieldRemaining.toFixed(1)}s (-65% DMG)
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* MISSION PANEL */}
            <div className="rounded-xl bg-[#081224]/86 border border-sky-400/25 px-4 py-3 shadow-lg">
              <div className="font-display text-xs font-bold tracking-wider text-sky-300 mb-1.5">
                {snapshot.levelTitle}
              </div>
              <div className="text-xs text-slate-400 mb-1">Objective</div>
              <div className="flex items-start gap-2 text-sm text-slate-100 font-medium leading-snug">
                {snapshot.objectiveCompleted ? (
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      isLevel5
                        ? 'text-amber-300'
                        : isLevel4
                          ? 'text-cyan-300'
                          : isLevel3
                            ? 'text-violet-300'
                            : isLevel2
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                    }`}
                  />
                ) : (
                  <Swords className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                )}
                <span>{snapshot.objectiveText}</span>
              </div>

              {snapshot.canFreeRoamTest && (
                <button
                  type="button"
                  onClick={() => managerRef.current?.openLevelCompletedSummary()}
                  className={`pointer-events-auto mt-3 w-full py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors border ${
                    isLevel4
                      ? 'bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-200'
                      : isLevel3
                        ? 'bg-violet-500/20 hover:bg-violet-500/30 border-violet-400/50 text-violet-200'
                        : isLevel2
                          ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200'
                          : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-200'
                  }`}
                >
                  Open Level {snapshot.levelId} Victory Screen
                </button>
              )}
            </div>
          </div>

          {/* TOP RIGHT: Level Indicator + Settings/Pause Button */}
          <div className="absolute top-5 right-5 flex items-center gap-3 pointer-events-auto">
            <div className="rounded-lg bg-[#081224]/88 border border-sky-400/25 px-3.5 py-2 text-sm font-semibold text-sky-100 tracking-wide">
              Level {snapshot.levelId}
            </div>
            <button
              type="button"
              onClick={() => managerRef.current?.pauseGame()}
              className="p-2.5 rounded-lg bg-[#081224]/88 hover:bg-[#102342] border border-sky-400/25 text-sky-200 hover:text-white transition-colors"
              title="Pause / Settings (ESC)"
              aria-label="Pause and Settings"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>

          {/* BOSS HEALTH BAR (UPPER-CENTER FOR LEVEL 3, 4 & 5 BOSSES; PROJECTED ABOVE BOSS FOR L1/L2) */}
          {snapshot.enemyHud && snapshot.enemyHud.visible && useUpperCenterBossBar && (
            <div
              className={`absolute top-5 left-1/2 -translate-x-1/2 max-w-[92vw] pointer-events-none ${
                isLevel5 ? 'w-[460px]' : 'w-[400px]'
              }`}
            >
              <div
                className={`rounded-xl px-4 py-2.5 shadow-2xl border ${
                  isLevel5
                    ? 'bg-[#080d22]/94'
                    : isLevel4
                      ? 'bg-[#170b0a]/92'
                      : 'bg-[#0c0a1d]/92'
                } ${
                  snapshot.enemyHud.isPoisoned
                    ? 'border-emerald-400/70'
                    : snapshot.enemyHud.isSlowed
                      ? 'border-violet-300/75'
                      : isLevel5
                        ? snapshot.enemyHud.phase >= 3
                          ? 'border-amber-300/85'
                          : snapshot.enemyHud.phase === 2
                            ? 'border-cyan-300/85'
                            : 'border-sky-400/65'
                        : snapshot.enemyHud.phase >= 2
                          ? isLevel4
                            ? 'border-red-400/80'
                            : 'border-fuchsia-400/75'
                          : isLevel4
                            ? 'border-orange-500/65'
                            : 'border-violet-500/55'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-bold mb-1.5">
                  <span
                    className={`font-display tracking-wide flex items-center gap-1.5 ${
                      isLevel5
                        ? 'text-sky-100'
                        : isLevel4
                          ? 'text-amber-100'
                          : 'text-violet-100'
                    }`}
                  >
                    {isLevel5 && <Zap className="w-3.5 h-3.5 text-cyan-300 shrink-0" />}
                    <span>
                      Lv. {snapshot.enemyHud.level} {snapshot.enemyHud.name}
                    </span>
                  </span>
                  <div className="flex items-center gap-2 text-[11px] shrink-0">
                    {snapshot.enemyHud.isPoisoned && (
                      <span className="text-emerald-300 font-semibold">Poisoned</span>
                    )}
                    {snapshot.enemyHud.isSlowed && (
                      <span className="text-violet-200 font-semibold">Webbed</span>
                    )}
                    {isLevel5 ? (
                      <span
                        className={`font-bold ${
                          snapshot.enemyHud.phase >= 3
                            ? 'text-amber-300'
                            : snapshot.enemyHud.phase === 2
                              ? 'text-cyan-300'
                              : 'text-sky-300'
                        }`}
                      >
                        Phase {snapshot.enemyHud.phase} ·{' '}
                        {snapshot.enemyHud.phaseLabel ?? 'Awakened Dragon'}
                      </span>
                    ) : (
                      snapshot.enemyHud.phase >= 2 && (
                        <span
                          className={`font-bold ${
                            isLevel4 ? 'text-red-300' : 'text-fuchsia-300'
                          }`}
                        >
                          Phase 2
                        </span>
                      )
                    )}
                  </div>
                </div>
                <div
                  className={`h-3 w-full rounded-full bg-slate-950 border overflow-hidden ${
                    isLevel5
                      ? 'border-sky-900/90'
                      : isLevel4
                        ? 'border-orange-900/80'
                        : 'border-violet-900/80'
                  }`}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-100"
                    style={{
                      width: `${Math.max(
                        0,
                        (snapshot.enemyHud.hp / snapshot.enemyHud.maxHp) * 100,
                      )}%`,
                      background: isLevel5
                        ? snapshot.enemyHud.phase >= 3
                          ? 'linear-gradient(90deg, #581c87 0%, #38bdf8 55%, #facc15 100%)'
                          : snapshot.enemyHud.phase === 2
                            ? 'linear-gradient(90deg, #312e81 0%, #6366f1 45%, #38bdf8 100%)'
                            : 'linear-gradient(90deg, #1d4ed8 0%, #0284c7 55%, #38bdf8 100%)'
                        : isLevel4
                          ? snapshot.enemyHud.phase >= 2
                            ? 'linear-gradient(90deg, #7f1d1d 0%, #ef4444 100%)'
                            : 'linear-gradient(90deg, #b91c1c 0%, #f97316 100%)'
                          : snapshot.enemyHud.phase >= 2
                            ? 'linear-gradient(90deg, #991b1b 0%, #c026d3 100%)'
                            : 'linear-gradient(90deg, #b91c1c 0%, #a855f7 100%)',
                    }}
                  />
                </div>
                <div className="flex items-center justify-end font-mono-nums text-[11px] text-slate-200 mt-1">
                  <span>
                    {snapshot.enemyHud.hp} / {snapshot.enemyHud.maxHp} HP
                  </span>
                </div>
              </div>
            </div>
          )}

          {snapshot.enemyHud && snapshot.enemyHud.visible && !useUpperCenterBossBar && (
            <div
              className="absolute -translate-x-1/2 -translate-y-full pointer-events-none"
              style={{
                left: `${snapshot.enemyHud.screenX}px`,
                top: `${snapshot.enemyHud.screenY}px`,
              }}
            >
              <div
                className={`rounded-lg bg-[#0a0f1d]/92 px-3 py-1.5 shadow-lg border ${
                  snapshot.enemyHud.isPoisoned
                    ? 'border-emerald-400/65'
                    : snapshot.enemyHud.isSlowed
                      ? 'border-violet-300/70'
                      : snapshot.enemyHud.phase >= 2
                        ? 'border-fuchsia-500/65'
                        : 'border-red-500/45'
                } ${snapshot.enemyHud.level >= 2 ? 'w-56' : 'w-44'}`}
              >
                <div className="flex items-center justify-between text-[11px] font-semibold mb-1">
                  <span className="text-red-200 truncate">
                    Lv. {snapshot.enemyHud.level} {snapshot.enemyHud.name}
                  </span>
                  {snapshot.enemyHud.phase >= 2 && (
                    <span className="text-[10px] font-bold text-fuchsia-300 ml-2 whitespace-nowrap">
                      Phase 2
                    </span>
                  )}
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-950 border border-red-900/80 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-100"
                    style={{
                      width: `${Math.max(
                        0,
                        (snapshot.enemyHud.hp / snapshot.enemyHud.maxHp) * 100,
                      )}%`,
                      background:
                        snapshot.enemyHud.phase >= 2
                          ? 'linear-gradient(90deg, #991b1b 0%, #d946ef 100%)'
                          : 'linear-gradient(90deg, #b91c1c 0%, #f97316 100%)',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between font-mono-nums text-[10px] text-slate-300 mt-0.5">
                  <span className="text-emerald-300 font-semibold">
                    {snapshot.enemyHud.isPoisoned
                      ? 'Poisoned'
                      : snapshot.enemyHud.isSlowed
                        ? 'Webbed'
                        : ''}
                  </span>
                  <span>
                    {snapshot.enemyHud.hp}/{snapshot.enemyHud.maxHp}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* FLOATING COMBAT DAMAGE NUMBERS */}
          {snapshot.damageNumbers.map((dn) => {
            const opacity = Math.max(0, 1 - dn.age / 0.85);
            const colorClass = dn.isPlayerTarget
              ? dn.damageType === 'shield'
                ? 'text-cyan-300 text-lg'
                : 'text-red-400 text-lg'
              : dn.damageType === 'web'
                ? 'text-violet-200 text-2xl'
                : dn.damageType === 'poison'
                  ? 'text-emerald-300 text-2xl'
                  : dn.damageType === 'fire'
                    ? 'text-amber-300 text-2xl'
                    : 'text-sky-200 text-xl';
            return (
              <div
                key={dn.id}
                className={`absolute -translate-x-1/2 font-mono-nums font-bold pointer-events-none ${colorClass}`}
                style={{
                  left: `${dn.x}px`,
                  top: `${dn.y}px`,
                  opacity,
                  textShadow: '0 2px 8px rgba(0,0,0,0.9)',
                }}
              >
                -{dn.value}
                {dn.damageType === 'shield' ? ' (Shield)' : ''}
              </div>
            );
          })}

          {/* CENTER AIM RETICLE */}
          {snapshot.screen === 'PLAYING' && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
              <div
                className={`w-3.5 h-3.5 rounded-full border transition-colors ${
                  snapshot.activeSkill === 'web_shooter' && webShooter.unlocked
                    ? 'border-violet-300/90'
                    : snapshot.activeSkill === 'poison_power' && poisonPower.unlocked
                      ? 'border-emerald-400/90'
                      : snapshot.activeSkill === 'fire_power' && fireball.unlocked
                        ? 'border-orange-400/90'
                        : 'border-sky-300/65'
                }`}
              />
              <div
                className={`w-1 h-1 rounded-full absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${
                  snapshot.activeSkill === 'web_shooter' && webShooter.unlocked
                    ? 'bg-violet-200'
                    : snapshot.activeSkill === 'poison_power' && poisonPower.unlocked
                      ? 'bg-emerald-300'
                      : snapshot.activeSkill === 'fire_power' && fireball.unlocked
                        ? 'bg-amber-300'
                        : 'bg-sky-200'
                }`}
              />
            </div>
          )}

          {/* BRIEF STATUS NOTICE BANNER */}
          {snapshot.statusBanner && (
            <div
              className={`absolute left-1/2 -translate-x-1/2 rounded-lg bg-[#091428]/92 border border-sky-400/40 px-4 py-2 text-sm text-sky-100 font-medium shadow-xl whitespace-nowrap ${
                useUpperCenterBossBar && snapshot.enemyHud?.visible
                  ? 'top-24'
                  : 'top-20'
              }`}
            >
              {snapshot.statusBanner}
            </div>
          )}

          {/* BOTTOM CENTER: Compact Desktop Controls Hint */}
          {snapshot.screen === 'PLAYING' && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-lg bg-[#071122]/82 border border-slate-700/60 px-4 py-1.5 text-xs text-slate-300 whitespace-nowrap">
              <span>WASD Move</span>
              <span className="mx-2 text-slate-600">·</span>
              <span>SPACE Jump</span>
              <span className="mx-2 text-slate-600">·</span>
              <span>LMB Attack</span>
              {showFireSlot && (
                <>
                  <span className="mx-2 text-slate-600">·</span>
                  <span>Q Fire</span>
                </>
              )}
              {showPoisonSlot && (
                <>
                  <span className="mx-2 text-slate-600">·</span>
                  <span>E Poison</span>
                </>
              )}
              {showWebSlot && (
                <>
                  <span className="mx-2 text-slate-600">·</span>
                  <span>R Web</span>
                </>
              )}
              {showShieldSlot && (
                <>
                  <span className="mx-2 text-slate-600">·</span>
                  <span>F Shield</span>
                </>
              )}
              <span className="mx-2 text-slate-600">·</span>
              <span>
                {snapshot.pointerLocked
                  ? 'Mouse Rotate'
                  : 'Click Scene / Right-Drag Camera'}
              </span>
              <span className="mx-2 text-slate-600">·</span>
              <span>ESC Pause</span>
            </div>
          )}

          {/* BOTTOM RIGHT: Skill Icons (Basic Attack + Fire Power + Poison Power) */}
          <div className="absolute bottom-5 right-5 flex items-end gap-3 pointer-events-auto">
            {/* Basic Attack Skill Slot */}
            <button
              type="button"
              onClick={() => managerRef.current?.selectSkill('basic_attack')}
              className={`relative w-16 h-16 rounded-xl border-2 flex flex-col items-center justify-center transition-colors overflow-hidden cursor-pointer ${
                snapshot.activeSkill === 'basic_attack'
                  ? 'bg-[#0b2342]/92 border-sky-400 text-sky-100 shadow-lg'
                  : 'bg-[#081224]/88 border-slate-700/80 text-slate-300 hover:border-sky-400/60'
              }`}
              title="Basic Attack (Left Mouse Button or 1)"
            >
              <Swords className="w-6 h-6 text-sky-300" />
              <span className="text-[10px] font-semibold mt-1 text-slate-200">
                LMB
              </span>
              {basicCdRatio > 0 && (
                <div
                  className="absolute inset-x-0 bottom-0 bg-slate-950/75 pointer-events-none"
                  style={{ height: `${basicCdRatio * 100}%` }}
                />
              )}
            </button>

            {showFireSlot && (
              <button
                type="button"
                onClick={() => managerRef.current?.selectSkill('fire_power')}
                className={`relative w-[72px] h-[72px] rounded-xl border-2 flex flex-col items-center justify-center transition-all overflow-hidden ${
                  snapshot.activeSkill === 'fire_power'
                    ? 'bg-[#2c1208]/95 border-amber-400 text-amber-100 shadow-xl cursor-pointer'
                    : 'bg-[#1f0f0a]/92 border-orange-500/75 text-orange-200 hover:border-amber-300 cursor-pointer'
                }`}
                title="Fire Power — Launch Fireball (Q or Left Click when selected, 15 MP)"
              >
                <Flame className="w-7 h-7 text-orange-400" />
                <span className="text-[10px] font-bold mt-0.5 text-amber-200">
                  Q · {fireball.manaCost} MP
                </span>

                {fireballCdRatio > 0 && (
                  <div
                    className="absolute inset-x-0 bottom-0 bg-slate-950/78 flex items-center justify-center pointer-events-none"
                    style={{ height: `${fireballCdRatio * 100}%` }}
                  >
                    <span className="font-mono-nums text-xs font-bold text-amber-200">
                      {fireball.cooldownRemaining.toFixed(1)}
                    </span>
                  </div>
                )}
              </button>
            )}

            {/* Poison Power Ability Slot (Locked in L2 until Black Serpent defeated, Unlocked after!) */}
            {showPoisonSlot && (
              <button
                type="button"
                onClick={() => managerRef.current?.selectSkill('poison_power')}
                className={`relative w-[72px] h-[72px] rounded-xl border-2 flex flex-col items-center justify-center transition-all overflow-hidden ${
                  !poisonPower.unlocked
                    ? 'bg-[#0b1220]/90 border-slate-700/80 text-slate-500 cursor-not-allowed'
                    : snapshot.activeSkill === 'poison_power'
                      ? 'bg-[#072617]/95 border-emerald-400 text-emerald-100 shadow-xl cursor-pointer'
                      : 'bg-[#071c12]/92 border-emerald-500/75 text-emerald-200 hover:border-emerald-300 cursor-pointer'
                }`}
                title={
                  poisonPower.unlocked
                    ? 'Poison Power — Launch Poison Orb with DoT (E or Left Click when selected, 18 MP)'
                    : 'Poison Power — Locked (Defeat the Black Serpent to unlock)'
                }
              >
                {poisonPower.unlocked ? (
                  <>
                    <Droplets className="w-7 h-7 text-emerald-400" />
                    <span className="text-[10px] font-bold mt-0.5 text-emerald-200">
                      E · {poisonPower.manaCost} MP
                    </span>
                  </>
                ) : (
                  <>
                    <div className="relative">
                      <Droplets className="w-6 h-6 text-slate-600" />
                      <Lock className="w-3.5 h-3.5 text-slate-300 absolute -bottom-0.5 -right-1.5" />
                    </div>
                    <span className="text-[10px] font-semibold mt-1 text-slate-400">
                      LOCKED
                    </span>
                  </>
                )}

                {poisonPower.unlocked && poisonCdRatio > 0 && (
                  <div
                    className="absolute inset-x-0 bottom-0 bg-slate-950/78 flex items-center justify-center pointer-events-none"
                    style={{ height: `${poisonCdRatio * 100}%` }}
                  >
                    <span className="font-mono-nums text-xs font-bold text-emerald-200">
                      {poisonPower.cooldownRemaining.toFixed(1)}
                    </span>
                  </div>
                )}
              </button>
            )}

            {/* Web Shooter Ability Slot (Locked in L3 until Giant Spider defeated, Unlocked after!) */}
            {showWebSlot && (
              <button
                type="button"
                onClick={() => managerRef.current?.selectSkill('web_shooter')}
                className={`relative w-[72px] h-[72px] rounded-xl border-2 flex flex-col items-center justify-center transition-all overflow-hidden ${
                  !webShooter.unlocked
                    ? 'bg-[#0b1220]/90 border-slate-700/80 text-slate-500 cursor-not-allowed'
                    : snapshot.activeSkill === 'web_shooter'
                      ? 'bg-[#21103a]/95 border-violet-300 text-violet-100 shadow-xl cursor-pointer'
                      : 'bg-[#170c29]/92 border-violet-400/75 text-violet-200 hover:border-violet-200 cursor-pointer'
                }`}
                title={
                  webShooter.unlocked
                    ? 'Web Shooter — Launch Silk Web Projectile that slows enemies (R or Left Click when selected, 16 MP)'
                    : 'Web Shooter — Locked (Defeat the Giant Spider to unlock)'
                }
              >
                {webShooter.unlocked ? (
                  <>
                    <WebIcon className="w-7 h-7 text-violet-200" />
                    <span className="text-[10px] font-bold mt-0.5 text-violet-200">
                      R · {webShooter.manaCost} MP
                    </span>
                  </>
                ) : (
                  <>
                    <div className="relative">
                      <WebIcon className="w-6 h-6 text-slate-600" />
                      <Lock className="w-3.5 h-3.5 text-slate-300 absolute -bottom-0.5 -right-1.5" />
                    </div>
                    <span className="text-[10px] font-semibold mt-1 text-slate-400">
                      LOCKED
                    </span>
                  </>
                )}

                {webShooter.unlocked && webCdRatio > 0 && (
                  <div
                    className="absolute inset-x-0 bottom-0 bg-slate-950/78 flex items-center justify-center pointer-events-none"
                    style={{ height: `${webCdRatio * 100}%` }}
                  >
                    <span className="font-mono-nums text-xs font-bold text-violet-200">
                      {webShooter.cooldownRemaining.toFixed(1)}
                    </span>
                  </div>
                )}
              </button>
            )}

            {/* Shield Power Ability Slot (Locked in L4 until Orc Lord defeated, Unlocked after!) */}
            {showShieldSlot && (
              <button
                type="button"
                onClick={() => managerRef.current?.activateShieldFromUI()}
                className={`relative w-[72px] h-[72px] rounded-xl border-2 flex flex-col items-center justify-center transition-all overflow-hidden ${
                  !shieldSkill.unlocked
                    ? 'bg-[#0b1220]/90 border-slate-700/80 text-slate-500 cursor-not-allowed'
                    : snapshot.shieldActive
                      ? 'bg-[#083047]/95 border-cyan-300 text-cyan-100 shadow-xl cursor-pointer'
                      : 'bg-[#071f33]/92 border-cyan-500/75 text-cyan-200 hover:border-cyan-300 cursor-pointer'
                }`}
                title={
                  shieldSkill.unlocked
                    ? 'Shield Power — Activate 4s protective barrier reducing damage by 65% (F, 20 MP, 8s CD)'
                    : 'Shield Power — Locked (Defeat the Orc Lord (Geld) to unlock)'
                }
              >
                {shieldSkill.unlocked ? (
                  <>
                    <Shield
                      className={`w-7 h-7 ${
                        snapshot.shieldActive ? 'text-white' : 'text-cyan-300'
                      }`}
                    />
                    <span className="text-[10px] font-bold mt-0.5 text-cyan-200">
                      {snapshot.shieldActive
                        ? `${snapshot.shieldRemaining.toFixed(1)}s ON`
                        : `F · ${shieldSkill.manaCost} MP`}
                    </span>
                  </>
                ) : (
                  <>
                    <div className="relative">
                      <Shield className="w-6 h-6 text-slate-600" />
                      <Lock className="w-3.5 h-3.5 text-slate-300 absolute -bottom-0.5 -right-1.5" />
                    </div>
                    <span className="text-[10px] font-semibold mt-1 text-slate-400">
                      LOCKED
                    </span>
                  </>
                )}

                {shieldSkill.unlocked && !snapshot.shieldActive && shieldCdRatio > 0 && (
                  <div
                    className="absolute inset-x-0 bottom-0 bg-slate-950/78 flex items-center justify-center pointer-events-none"
                    style={{ height: `${shieldCdRatio * 100}%` }}
                  >
                    <span className="font-mono-nums text-xs font-bold text-cyan-200">
                      {shieldSkill.cooldownRemaining.toFixed(1)}
                    </span>
                  </div>
                )}
              </button>
            )}
          </div>
        </>
      )}

      {/* ===================================================================
          MAIN MENU OVERLAY (LIVE 3D CRYSTAL CAVERN BACKDROP)
         =================================================================== */}
      {snapshot.screen === 'MAIN_MENU' && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between p-10 pointer-events-auto bg-gradient-to-r from-[#040914]/80 via-[#040914]/38 to-transparent">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold tracking-widest text-sky-300/90">
              CHRONICLES OF RIMURU · LEVELS 1 – 5
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNewGameConfirmation(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 border border-emerald-300/40 text-sm font-bold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                New Game
              </button>
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0a162b]/90 hover:bg-[#122544] border border-sky-400/25 text-sm font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4 text-sky-400" />
                Settings
              </button>
            </div>
          </div>

          {showSettings ? (
            <div className="my-auto mx-auto w-full max-w-md">
              <SettingsPanel
                snapshot={snapshot}
                managerRef={managerRef}
                onClose={() => setShowSettings(false)}
              />
            </div>
          ) : (
            <div className="my-auto max-w-2xl">
              <div className="text-sm font-medium text-sky-300 mb-3">
                3D Fantasy Adventure · Underground Crystal Realms
              </div>
              <h1 className="font-display text-5xl md:text-6xl font-bold text-white tracking-wide leading-tight mb-4">
                Rimuru’s Awakening
              </h1>
              <p className="text-slate-300 text-base leading-relaxed mb-8 max-w-xl">
                Battle through all five subterranean crystal trials: claim Fire Power in{' '}
                <strong className="text-sky-200">Level 1</strong>, Poison Power in{' '}
                <strong className="text-emerald-300">Level 2</strong>, Web Shooter in{' '}
                <strong className="text-violet-300">Level 3</strong>, Shield Power in{' '}
                <strong className="text-orange-300">Level 4</strong>, and challenge
                Veldora in{' '}
                <strong className="text-amber-300">Level 5: The Dragon’s Trial</strong>{' '}
                to open the Ancient Door.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => managerRef.current?.startNewLevel1()}
                  className="flex items-center gap-2 px-5 py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm shadow-lg transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Level 1: Cave Awakening
                </button>
                <button
                  type="button"
                  onClick={() => managerRef.current?.startNewLevel2()}
                  disabled={snapshot.highestUnlockedLevel < 2}
                  className={`flex items-center gap-2 px-5 py-3.5 rounded-xl font-bold text-sm shadow-lg transition-colors ${
                    snapshot.highestUnlockedLevel >= 2
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                      : 'bg-slate-800/80 border border-slate-500/30 text-slate-400 opacity-75 cursor-not-allowed'
                  }`}
                >
                  <Droplets className="w-4 h-4" />
                  Level 2: Poison Serpent’s Den
                  {snapshot.highestUnlockedLevel < 2 && (
                    <span className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
                      <Lock className="w-3 h-3" />
                      Locked
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => managerRef.current?.startNewLevel3()}
                  disabled={snapshot.highestUnlockedLevel < 3}
                  className={`flex items-center gap-2 px-5 py-3.5 rounded-xl font-bold text-sm shadow-lg transition-colors ${
                    snapshot.highestUnlockedLevel >= 3
                      ? 'bg-violet-500 hover:bg-violet-400 text-slate-950 cursor-pointer'
                      : 'bg-slate-800/80 border border-slate-500/30 text-slate-400 opacity-75 cursor-not-allowed'
                  }`}
                >
                  <WebIcon className="w-4 h-4" />
                  Level 3: Spider’s Lair
                  {snapshot.highestUnlockedLevel < 3 && (
                    <span className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
                      <Lock className="w-3 h-3" />
                      Locked
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => managerRef.current?.startNewLevel4()}
                  disabled={snapshot.highestUnlockedLevel < 4}
                  className={`flex items-center gap-2 px-5 py-3.5 rounded-xl font-bold text-sm shadow-lg transition-colors ${
                    snapshot.highestUnlockedLevel >= 4
                      ? 'bg-orange-500 hover:bg-orange-400 text-slate-950 cursor-pointer'
                      : 'bg-slate-800/80 border border-slate-500/30 text-slate-400 opacity-75 cursor-not-allowed'
                  }`}
                >
                  <Shield className="w-4 h-4" />
                  Level 4: Orc Lord’s Domain
                  {snapshot.highestUnlockedLevel < 4 && (
                    <span className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
                      <Lock className="w-3 h-3" />
                      Locked
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => managerRef.current?.startNewLevel5()}
                  disabled={snapshot.highestUnlockedLevel < 5}
                  className={`flex items-center gap-2 px-5 py-3.5 rounded-xl font-bold text-sm shadow-lg transition-colors ${
                    snapshot.highestUnlockedLevel >= 5
                      ? 'bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-300 hover:from-cyan-300 hover:to-amber-200 text-slate-950 cursor-pointer'
                      : 'bg-slate-800/80 border border-slate-500/30 text-slate-400 opacity-75 cursor-not-allowed'
                  }`}
                >
                  <Zap className="w-4 h-4" />
                  Level 5: The Dragon’s Trial
                  {snapshot.highestUnlockedLevel < 5 && (
                    <span className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
                      <Lock className="w-3 h-3" />
                      Locked
                    </span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Clean Desktop Controls Reference */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300/90 border-t border-white/10 pt-4 max-w-3xl">
            <span>
              <strong className="text-sky-300">W A S D</strong> Move
            </span>
            <span>
              <strong className="text-sky-300">SPACE</strong> Jump
            </span>
            <span>
              <strong className="text-sky-300">Left Click</strong> Basic Attack
            </span>
            <span>
              <strong className="text-amber-300">Q</strong> Fire Power
            </span>
            <span>
              <strong className="text-emerald-300">E</strong> Poison Power
            </span>
            <span>
              <strong className="text-violet-300">R</strong> Web Shooter
            </span>
            <span>
              <strong className="text-cyan-300">F</strong> Shield Power
            </span>
            <span>
              <strong className="text-sky-300">Mouse</strong> Camera Rotation
            </span>
            <span>
              <strong className="text-sky-300">ESC</strong> Pause
            </span>
          </div>

          {showNewGameConfirmation && (
            <div
              className="absolute inset-0 z-30 flex items-center justify-center bg-[#030812]/80 p-6"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="new-game-title"
              aria-describedby="new-game-description"
            >
              <div className="w-full max-w-md rounded-2xl bg-[#0a162b] border border-amber-400/45 p-7 shadow-2xl">
                <h2
                  id="new-game-title"
                  className="font-display text-2xl font-bold text-white tracking-wide mb-3"
                >
                  Start a New Adventure?
                </h2>
                <p
                  id="new-game-description"
                  className="text-sm leading-relaxed text-slate-300 mb-7"
                >
                  All completed levels and acquired powers will be reset. Are you sure?
                </p>
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowNewGameConfirmation(false)}
                    className="px-5 py-2.5 rounded-lg bg-[#10203a] hover:bg-[#193056] border border-slate-500/40 text-slate-200 font-semibold text-sm transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewGameConfirmation(false);
                      setShowSettings(false);
                      managerRef.current?.startNewGame();
                    }}
                    className="px-5 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
                  >
                    Confirm
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================
          ABILITY ACQUISITION REWARD SEQUENCE (FIRE, POISON, WEB, OR SHIELD)
         =================================================================== */}
      {snapshot.screen === 'ABILITY_UNLOCK' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-auto bg-[#050a14]/65 p-6">
          {unlockedShieldThisLevel ? (
            <div className="w-full max-w-lg rounded-2xl bg-[#071828]/96 border-2 border-cyan-400/80 p-8 text-center shadow-2xl">
              <div className="w-20 h-20 mx-auto mb-5 rounded-full bg-gradient-to-br from-sky-200 via-cyan-400 to-blue-700 flex items-center justify-center shadow-xl border-2 border-cyan-100">
                <Shield className="w-10 h-10 text-white" />
              </div>
              <div className="text-xs font-bold tracking-[0.18em] text-cyan-300 mb-2">
                Rimuru absorbed the Orc Lord&apos;s power!
              </div>
              <h2 className="font-display text-3xl md:text-4xl font-bold text-white tracking-wider mb-3">
                NEW ABILITY UNLOCKED: SHIELD POWER
              </h2>
              <p className="text-slate-200 text-base leading-relaxed mb-7">
                Shield Power is saved and becomes available in Level 5. Press{' '}
                <strong className="text-cyan-300">F</strong> there to activate a
                4-second magicule barrier that reduces incoming damage by 65% (20 MP,
                8s cooldown).
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => managerRef.current?.continueFromAbilityUnlock()}
                  className="px-6 py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
                >
                  Continue
                </button>
              </div>
            </div>
          ) : unlockedWebThisLevel ? (
            <div className="w-full max-w-lg rounded-2xl bg-[#120b24]/96 border-2 border-violet-400/75 p-8 text-center shadow-2xl">
              <div className="w-20 h-20 mx-auto mb-5 rounded-full bg-gradient-to-br from-fuchsia-300 via-violet-500 to-indigo-700 flex items-center justify-center shadow-xl border-2 border-violet-200">
                <WebIcon className="w-10 h-10 text-white" />
              </div>
              <div className="text-xs font-bold tracking-[0.22em] text-violet-300 mb-2">
                WEB SHOOTER ACQUIRED!
              </div>
              <h2 className="font-display text-4xl font-bold text-white tracking-wider mb-3">
                WEB SHOOTER UNLOCKED
              </h2>
              <p className="text-slate-200 text-base leading-relaxed mb-7">
                Rimuru absorbed the Giant Spider’s silk essence. Web Shooter is saved
                and becomes available from Level 4 onwards. Press{' '}
                <strong className="text-violet-300">R</strong> (16 MP) there to launch
                white-purple web projectiles that deal damage and briefly slow enemies.
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => managerRef.current?.continueFromAbilityUnlock()}
                  className="px-6 py-3 rounded-xl bg-violet-400 hover:bg-violet-300 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
                >
                  Continue
                </button>
              </div>
            </div>
          ) : unlockedPoisonThisLevel ? (
            <div className="w-full max-w-lg rounded-2xl bg-[#071612]/96 border-2 border-emerald-400/75 p-8 text-center shadow-2xl">
              <div className="w-20 h-20 mx-auto mb-5 rounded-full bg-gradient-to-br from-lime-400 via-emerald-500 to-green-700 flex items-center justify-center shadow-xl border-2 border-emerald-200">
                <Droplets className="w-10 h-10 text-white" />
              </div>
              <div className="text-xs font-bold tracking-[0.22em] text-emerald-300 mb-2">
                NEW ABILITY ACQUIRED!
              </div>
              <h2 className="font-display text-4xl font-bold text-white tracking-wider mb-3">
                POISON POWER UNLOCKED
              </h2>
              <p className="text-slate-200 text-base leading-relaxed mb-7">
                Rimuru absorbed the Black Serpent’s venom. Poison Power is saved and
                becomes available from Level 3 onwards. Press{' '}
                <strong className="text-emerald-300">E</strong> (18 MP) there to launch
                venomous orbs that deal impact damage and poison damage over time.
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => managerRef.current?.continueFromAbilityUnlock()}
                  className="px-6 py-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
                >
                  Continue
                </button>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-lg rounded-2xl bg-[#0a1324]/96 border-2 border-amber-400/70 p-8 text-center shadow-2xl">
              <div className="w-20 h-20 mx-auto mb-5 rounded-full bg-gradient-to-br from-amber-400 via-orange-500 to-red-600 flex items-center justify-center shadow-xl border-2 border-amber-200">
                <Flame className="w-10 h-10 text-white" />
              </div>
              <div className="text-xs font-bold tracking-[0.22em] text-amber-300 mb-2">
                NEW ABILITY UNLOCKED!
              </div>
              <h2 className="font-display text-4xl font-bold text-white tracking-wider mb-3">
                FIRE POWER
              </h2>
              <p className="text-slate-200 text-base leading-relaxed mb-7">
                Fire Power is saved and becomes available in Level 2. Press Q there to
                launch powerful fireballs.
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => managerRef.current?.continueFromAbilityUnlock()}
                  className="px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
                >
                  Continue
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================
          FINAL DOOR OPENING SEQUENCE (UNOBSTRUCTED 3D VIEW + CINEMATIC CAPTION)
         =================================================================== */}
      {snapshot.screen === 'FINAL_DOOR_SEQUENCE' && (
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-end items-center pb-12 px-6">
          <div className="rounded-2xl bg-[#071124]/88 border border-amber-300/60 px-7 py-4 text-center shadow-2xl max-w-xl">
            <div className="flex items-center justify-center gap-2 text-[11px] font-bold tracking-[0.24em] text-cyan-300 mb-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>VELDORA DEFEATED</span>
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            </div>
            <div className="font-display text-lg md:text-xl font-bold tracking-wider text-amber-100">
              {snapshot.doorSequenceText ?? 'THE ANCIENT DOOR IS OPENING!'}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          LEVEL COMPLETED / FINAL VICTORY SCREEN (LEVELS 1 – 5)
         =================================================================== */}
      {snapshot.screen === 'LEVEL_COMPLETED' && (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center pointer-events-auto p-6"
          style={{
            background: isLevel5
              ? 'radial-gradient(circle at 50% 25%, rgba(217, 155, 38, 0.34) 0%, rgba(14, 52, 98, 0.86) 38%, rgba(5, 10, 22, 0.96) 78%)'
              : isLevel4
                ? 'radial-gradient(circle at 50% 30%, rgba(16, 62, 92, 0.92) 0%, rgba(6, 10, 22, 0.97) 72%)'
                : isLevel3
                  ? 'radial-gradient(circle at 50% 30%, rgba(58, 28, 98, 0.9) 0%, rgba(7, 8, 22, 0.97) 72%)'
                  : isLevel2
                    ? 'radial-gradient(circle at 50% 30%, rgba(16, 62, 54, 0.88) 0%, rgba(5, 10, 22, 0.96) 72%)'
                    : 'radial-gradient(circle at 50% 30%, rgba(14, 42, 82, 0.88) 0%, rgba(5, 10, 22, 0.96) 72%)',
          }}
        >
          {isLevel5 ? (
            <div className="w-full max-w-2xl rounded-2xl bg-[#071124]/96 border-2 border-amber-300/75 p-8 md:p-9 text-center shadow-2xl">
              {/* Final Victory Golden-Blue Radiant Emblem */}
              <div className="relative w-20 h-20 mx-auto mb-4 rounded-full bg-gradient-to-br from-amber-200 via-amber-400 to-sky-500 flex items-center justify-center shadow-2xl border-2 border-amber-100">
                <Crown className="w-10 h-10 text-slate-950" />
              </div>

              <div className="flex items-center justify-center gap-2 text-xs font-bold tracking-[0.22em] text-cyan-300 mb-2">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>LEVEL 5 · THE DRAGON’S TRIAL</span>
                <Sparkles className="w-4 h-4 text-amber-300" />
              </div>

              <h1 className="font-display text-3xl md:text-4xl font-bold text-amber-200 tracking-wider mb-3">
                GAME COMPLETE!
              </h1>

              <div className="text-base font-bold tracking-wider text-white mb-1">
                VELDORA DEFEATED!
              </div>
              <div className="text-sm font-bold tracking-wider text-cyan-300 mb-3">
                THE ANCIENT DOOR HAS BEEN OPENED!
              </div>
              <p className="text-slate-200 text-sm leading-relaxed max-w-lg mx-auto mb-6">
                Rimuru has conquered all five trials and completed his awakening
                journey.
              </p>

              {/* Final Player Stats Summary (Level 5, 280/280 HP, 150/150 MP) */}
              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 rounded-xl bg-[#0b1d38] border border-amber-300/35 px-5 py-3 mb-5 text-sm font-mono-nums text-slate-200">
                <span>
                  Level: <strong className="text-amber-200">{snapshot.playerLevel}</strong>
                </span>
                <span>
                  HP:{' '}
                  <strong className="text-emerald-300">
                    {snapshot.maxHp}/{snapshot.maxHp}
                  </strong>
                </span>
                <span>
                  MP:{' '}
                  <strong className="text-sky-300">
                    {snapshot.maxMp}/{snapshot.maxMp}
                  </strong>
                </span>
              </div>

              {/* All Four Acquired Abilities Mastered Across the 5 Trials */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-left mb-7">
                <div className="flex items-center gap-2.5 rounded-xl bg-[#161529] border border-amber-400/40 px-3 py-2.5">
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center shrink-0 border border-amber-200/70">
                    <Flame className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-amber-300">
                      Q · Mastered
                    </div>
                    <div className="font-display text-xs font-bold text-white truncate">
                      Fire Power
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-xl bg-[#0d1f1b] border border-emerald-400/45 px-3 py-2.5">
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-lime-400 to-emerald-600 flex items-center justify-center shrink-0 border border-emerald-200/70">
                    <Droplets className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-emerald-300">
                      E · Mastered
                    </div>
                    <div className="font-display text-xs font-bold text-white truncate">
                      Poison Power
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-xl bg-[#1c1033] border border-violet-300/45 px-3 py-2.5">
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-fuchsia-300 to-violet-600 flex items-center justify-center shrink-0 border border-violet-200/70">
                    <WebIcon className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-violet-300">
                      R · Mastered
                    </div>
                    <div className="font-display text-xs font-bold text-white truncate">
                      Web Shooter
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-xl bg-[#08283e] border border-cyan-300/55 px-3 py-2.5">
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-sky-200 to-cyan-500 flex items-center justify-center shrink-0 border border-cyan-100/80">
                    <Shield className="w-4 h-4 text-slate-950" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-cyan-300">
                      F · Mastered
                    </div>
                    <div className="font-display text-xs font-bold text-white truncate">
                      Shield Power
                    </div>
                  </div>
                </div>
              </div>

              {/* Final level has no next-level action. */}
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => managerRef.current?.leaveToMainMenu()}
                  className="w-full sm:w-auto min-w-[260px] py-3.5 px-8 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-sky-400 hover:from-amber-200 hover:to-sky-300 text-slate-950 font-bold text-sm tracking-wider shadow-xl transition-colors cursor-pointer"
                >
                  RETURN TO MAIN MENU
                </button>
              </div>
            </div>
          ) : isLevel4 ? (
            <div className="w-full max-w-2xl rounded-2xl bg-[#081626]/96 border border-cyan-400/60 p-8 md:p-9 text-center shadow-2xl">
              <div className="flex items-center justify-center gap-2 text-xs font-semibold tracking-[0.2em] text-cyan-300 mb-2.5">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <span>ORC LORD’S DOMAIN · VICTORY</span>
                <Sparkles className="w-4 h-4 text-cyan-400" />
              </div>

              <h1 className="font-display text-4xl font-bold text-cyan-100 tracking-wide mb-2.5">
                LEVEL 4 COMPLETED!
              </h1>
              <div className="text-sm font-semibold tracking-wider text-slate-200 mb-1">
                ORC LORD (GELD) DEFEATED!
              </div>
              <div className="text-sm font-semibold tracking-wider text-cyan-300 mb-5">
                SHIELD POWER ACQUIRED!
              </div>

              {/* Player Progression Stats Summary */}
              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 rounded-xl bg-[#0d2238] border border-cyan-400/25 px-5 py-3 mb-5 text-sm font-mono-nums text-slate-200">
                <span>
                  Level: <strong className="text-white">{snapshot.playerLevel}</strong>
                </span>
                <span>
                  HP:{' '}
                  <strong className="text-emerald-300">
                    {snapshot.maxHp}/{snapshot.maxHp}
                  </strong>
                </span>
                <span>
                  MP:{' '}
                  <strong className="text-sky-300">
                    {snapshot.maxMp}/{snapshot.maxMp}
                  </strong>
                </span>
              </div>

              {/* All Four Acquired Abilities Preserved For Level 5 */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-left mb-7">
                <div className="flex items-center gap-2.5 rounded-xl bg-[#161529] border border-amber-400/35 px-3 py-2.5">
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center shrink-0 border border-amber-200/70">
                    <Flame className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-amber-300">
                      Q · 15 MP
                    </div>
                    <div className="font-display text-xs font-bold text-white truncate">
                      Fire Power
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-xl bg-[#0d1f1b] border border-emerald-400/40 px-3 py-2.5">
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-lime-400 to-emerald-600 flex items-center justify-center shrink-0 border border-emerald-200/70">
                    <Droplets className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-emerald-300">
                      E · 18 MP
                    </div>
                    <div className="font-display text-xs font-bold text-white truncate">
                      Poison Power
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-xl bg-[#1c1033] border border-violet-300/45 px-3 py-2.5">
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-fuchsia-300 to-violet-600 flex items-center justify-center shrink-0 border border-violet-200/70">
                    <WebIcon className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-violet-300">
                      R · 16 MP
                    </div>
                    <div className="font-display text-xs font-bold text-white truncate">
                      Web Shooter
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-xl bg-[#08283e] border border-cyan-300/65 px-3 py-2.5">
                  <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-sky-200 to-cyan-500 flex items-center justify-center shrink-0 border border-cyan-100/80">
                    <Shield className="w-4 h-4 text-slate-950" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-cyan-300">
                      New · F · 20 MP
                    </div>
                    <div className="font-display text-xs font-bold text-white truncate">
                      Shield Power
                    </div>
                  </div>
                </div>
              </div>

              {snapshot.statusBanner && (
                <div className="mb-5 rounded-lg bg-[#0d2842] border border-cyan-400/45 px-4 py-2 text-xs text-cyan-100">
                  {snapshot.statusBanner}
                </div>
              )}

              {/* Exactly Two Primary Buttons: LEAVE & NEXT LEVEL */}
              <div className="grid grid-cols-2 gap-4 mb-4">
                <button
                  type="button"
                  onClick={() => managerRef.current?.leaveToMainMenu()}
                  className="py-3.5 px-6 rounded-xl bg-[#10243d] hover:bg-[#193559] border border-cyan-400/35 text-slate-100 font-bold text-sm tracking-wider transition-colors cursor-pointer"
                >
                  LEAVE
                </button>
                <button
                  type="button"
                  onClick={() => managerRef.current?.goToNextLevel()}
                  className="py-3.5 px-6 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 text-slate-950 font-bold text-sm tracking-wider shadow-lg transition-colors cursor-pointer"
                >
                  NEXT LEVEL
                </button>
              </div>

              <button
                type="button"
                onClick={() => managerRef.current?.enterFreeRoamAbilityTest()}
                className="text-xs font-medium text-cyan-300 hover:text-cyan-200 underline underline-offset-4 transition-colors cursor-pointer"
              >
                Stay in Fortress
              </button>
            </div>
          ) : isLevel3 ? (
            <div className="w-full max-w-2xl rounded-2xl bg-[#100a22]/96 border border-violet-400/55 p-8 md:p-9 text-center shadow-2xl">
              <div className="flex items-center justify-center gap-2 text-xs font-semibold tracking-[0.2em] text-violet-300 mb-2.5">
                <Sparkles className="w-4 h-4 text-violet-400" />
                <span>SPIDER’S LAIR · VICTORY</span>
                <Sparkles className="w-4 h-4 text-violet-400" />
              </div>

              <h1 className="font-display text-4xl font-bold text-violet-100 tracking-wide mb-2.5">
                LEVEL 3 COMPLETED!
              </h1>
              <div className="text-sm font-semibold tracking-wider text-slate-200 mb-1">
                GIANT SPIDER DEFEATED!
              </div>
              <div className="text-sm font-semibold tracking-wider text-violet-300 mb-5">
                WEB SHOOTER ACQUIRED!
              </div>

              {/* Player Progression Stats Summary */}
              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 rounded-xl bg-[#170f30] border border-violet-400/25 px-5 py-3 mb-5 text-sm font-mono-nums text-slate-200">
                <span>
                  Level: <strong className="text-white">{snapshot.playerLevel}</strong>
                </span>
                <span>
                  HP:{' '}
                  <strong className="text-emerald-300">
                    {snapshot.maxHp}/{snapshot.maxHp}
                  </strong>
                </span>
                <span>
                  MP:{' '}
                  <strong className="text-sky-300">
                    {snapshot.maxMp}/{snapshot.maxMp}
                  </strong>
                </span>
              </div>

              {/* All Three Acquired Abilities */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left mb-7">
                <div className="flex items-center gap-3 rounded-xl bg-[#161529] border border-amber-400/35 px-3.5 py-3">
                  <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center shrink-0 border border-amber-200/70">
                    <Flame className="w-5 h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-amber-300">
                      Key Q · 15 MP
                    </div>
                    <div className="font-display text-sm font-bold text-white truncate">
                      Fire Power
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#0d1f1b] border border-emerald-400/40 px-3.5 py-3">
                  <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-lime-400 to-emerald-600 flex items-center justify-center shrink-0 border border-emerald-200/70">
                    <Droplets className="w-5 h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-emerald-300">
                      Key E · 18 MP
                    </div>
                    <div className="font-display text-sm font-bold text-white truncate">
                      Poison Power
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-xl bg-[#1c1033] border border-violet-300/55 px-3.5 py-3">
                  <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-fuchsia-300 to-violet-600 flex items-center justify-center shrink-0 border border-violet-200/80">
                    <WebIcon className="w-5 h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-violet-300">
                      New · Key R · 16 MP
                    </div>
                    <div className="font-display text-sm font-bold text-white truncate">
                      Web Shooter
                    </div>
                  </div>
                </div>
              </div>

              {snapshot.statusBanner && (
                <div className="mb-5 rounded-lg bg-[#1c1438] border border-violet-400/40 px-4 py-2 text-xs text-violet-100">
                  {snapshot.statusBanner}
                </div>
              )}

              {/* Exactly Two Primary Buttons: LEAVE & NEXT LEVEL */}
              <div className="grid grid-cols-2 gap-4 mb-4">
                <button
                  type="button"
                  onClick={() => managerRef.current?.leaveToMainMenu()}
                  className="py-3.5 px-6 rounded-xl bg-[#161935] hover:bg-[#212650] border border-violet-400/35 text-slate-100 font-bold text-sm tracking-wider transition-colors cursor-pointer"
                >
                  LEAVE
                </button>
                <button
                  type="button"
                  onClick={() => managerRef.current?.goToNextLevel()}
                  className="py-3.5 px-6 rounded-xl bg-gradient-to-r from-violet-400 to-fuchsia-400 hover:from-violet-300 hover:to-fuchsia-300 text-slate-950 font-bold text-sm tracking-wider shadow-lg transition-colors cursor-pointer"
                >
                  NEXT LEVEL
                </button>
              </div>

              <button
                type="button"
                onClick={() => managerRef.current?.enterFreeRoamAbilityTest()}
                className="text-xs font-medium text-violet-300 hover:text-violet-200 underline underline-offset-4 transition-colors cursor-pointer"
              >
                Stay in Cavern &amp; Test Fire + Poison Powers
              </button>
            </div>
          ) : isLevel2 ? (
            <div className="w-full max-w-xl rounded-2xl bg-[#08161a]/96 border border-emerald-400/55 p-9 text-center shadow-2xl">
              <div className="flex items-center justify-center gap-2 text-xs font-semibold tracking-[0.2em] text-emerald-300 mb-3">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <span>POISON SERPENT’S DEN · VICTORY</span>
                <Sparkles className="w-4 h-4 text-emerald-400" />
              </div>

              <h1 className="font-display text-4xl font-bold text-emerald-200 tracking-wide mb-3">
                LEVEL 2 COMPLETED!
              </h1>
              <div className="text-sm font-semibold tracking-wider text-slate-200 mb-1">
                BOSS DEFEATED: BLACK SERPENT
              </div>
              <div className="text-sm font-semibold tracking-wider text-emerald-300 mb-7">
                NEW ABILITY ACQUIRED: POISON POWER
              </div>

              {/* Both Acquired Abilities Shown Clearly (Fire Power + Poison Power) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-left mb-8">
                <div className="flex items-center gap-3.5 rounded-xl bg-[#131829] border border-amber-400/35 px-4 py-3.5">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center shrink-0 border border-amber-200/70">
                    <Flame className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-amber-300">
                      Retained · Key Q
                    </div>
                    <div className="font-display text-base font-bold text-white">
                      FIRE POWER
                    </div>
                    <div className="text-[11px] text-slate-300">
                      Blazing fireball (15 MP)
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3.5 rounded-xl bg-[#0b211a] border border-emerald-400/45 px-4 py-3.5">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-lime-400 to-emerald-600 flex items-center justify-center shrink-0 border border-emerald-200/70">
                    <Droplets className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-emerald-300">
                      New · Key E
                    </div>
                    <div className="font-display text-base font-bold text-white">
                      POISON POWER
                    </div>
                    <div className="text-[11px] text-slate-300">
                      Venom orb + DoT (18 MP)
                    </div>
                  </div>
                </div>
              </div>

              {/* Primary Mandatory Buttons: LEAVE & NEXT LEVEL */}
              <div className="grid grid-cols-2 gap-4 mb-4">
                <button
                  type="button"
                  onClick={() => managerRef.current?.leaveToMainMenu()}
                  className="py-3.5 px-6 rounded-xl bg-[#10203a] hover:bg-[#193056] border border-sky-400/30 text-slate-100 font-bold text-sm tracking-wider transition-colors cursor-pointer"
                >
                  LEAVE
                </button>
                <button
                  type="button"
                  onClick={() => managerRef.current?.goToNextLevel()}
                  className="py-3.5 px-6 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 text-slate-950 font-bold text-sm tracking-wider shadow-lg transition-colors cursor-pointer"
                >
                  NEXT LEVEL
                </button>
              </div>

              <button
                type="button"
                onClick={() => managerRef.current?.enterFreeRoamAbilityTest()}
                className="text-xs font-medium text-emerald-300 hover:text-emerald-200 underline underline-offset-4 transition-colors cursor-pointer"
              >
                Stay in Cavern &amp; Test Fire Power
              </button>
            </div>
          ) : (
            <div className="w-full max-w-xl rounded-2xl bg-[#091326]/96 border border-amber-400/50 p-9 text-center shadow-2xl">
              <div className="flex items-center justify-center gap-2 text-xs font-semibold tracking-[0.2em] text-sky-300 mb-3">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>CAVE AWAKENING · VICTORY</span>
                <Sparkles className="w-4 h-4 text-amber-400" />
              </div>

              <h1 className="font-display text-4xl font-bold text-amber-200 tracking-wide mb-3">
                LEVEL 1 COMPLETED!
              </h1>
              <p className="text-slate-200 text-base mb-7">
                You defeated the Fire Wolf and acquired Fire Power.
              </p>

              {/* Fire Power Reward Card */}
              <div className="flex items-center gap-4 text-left rounded-xl bg-[#0f1d36] border border-amber-400/35 px-5 py-4 mb-8">
                <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center shrink-0 border border-amber-200/70">
                  <Flame className="w-8 h-8 text-white" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-amber-300 tracking-wide">
                    Ability Acquired · Carried Into Level 2
                  </div>
                  <div className="font-display text-lg font-bold text-white">
                    Fire Power
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    Press Q or Left Click (when selected) to launch blazing
                    fireballs (15 MP).
                  </div>
                </div>
              </div>

              {/* Primary Mandatory Buttons: LEAVE & NEXT LEVEL (Enters Level 2!) */}
              <div className="grid grid-cols-2 gap-4 mb-4">
                <button
                  type="button"
                  onClick={() => managerRef.current?.leaveToMainMenu()}
                  className="py-3.5 px-6 rounded-xl bg-[#10203a] hover:bg-[#193056] border border-sky-400/30 text-slate-100 font-bold text-sm tracking-wider transition-colors cursor-pointer"
                >
                  LEAVE
                </button>
                <button
                  type="button"
                  onClick={() => managerRef.current?.goToNextLevel()}
                  className="py-3.5 px-6 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-bold text-sm tracking-wider shadow-lg transition-colors cursor-pointer"
                >
                  NEXT LEVEL
                </button>
              </div>

              <button
                type="button"
                onClick={() => managerRef.current?.enterFreeRoamAbilityTest()}
                className="text-xs font-medium text-sky-300 hover:text-sky-200 underline underline-offset-4 transition-colors cursor-pointer"
              >
                Stay in Cave
              </button>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================
          LEVEL 3 TRANSITION SCREEN (MODULAR READY-FOR-LEVEL-3 SCREEN)
         =================================================================== */}
      {snapshot.screen === 'LEVEL_TRANSITION' && (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center pointer-events-auto p-6"
          style={{
            background:
              'radial-gradient(circle at 50% 25%, rgba(16, 44, 74, 0.94) 0%, rgba(5, 9, 18, 0.98) 75%)',
          }}
        >
          <div className="w-full max-w-xl rounded-2xl bg-[#091326]/96 border border-sky-400/35 p-9 text-center shadow-2xl">
            <div className="text-xs font-semibold tracking-[0.22em] text-emerald-400 mb-3">
              ADVENTURE CONTINUES
            </div>
            <h1 className="font-display text-4xl font-bold text-white tracking-wide mb-3">
              LEVEL {snapshot.nextLevelDescriptor?.id ?? 3} – COMING SOON
            </h1>
            <p className="text-slate-300 text-sm leading-relaxed mb-7">
              {snapshot.nextLevelDescriptor?.objective ??
                'Beyond the Poison Serpent’s Den awaits the next chapter of Rimuru’s journey.'}{' '}
              Your character progression and unlocked abilities are preserved for
              Level 3.
            </p>

            {/* Carried-Over Progression Summary */}
            <div className="rounded-xl bg-[#0e1b33] border border-slate-700/80 p-5 mb-7 text-left">
              <div className="text-xs font-semibold text-sky-300 mb-3">
                Preserved Progression for Level 3+
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm mb-4">
                <div className="text-slate-300">
                  Character:{' '}
                  <strong className="text-white">
                    {snapshot.playerName} (Lv. {snapshot.playerLevel})
                  </strong>
                </div>
                <div className="text-slate-300 font-mono-nums">
                  HP {snapshot.maxHp}/{snapshot.maxHp} · MP {snapshot.maxMp}/
                  {snapshot.maxMp}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 border-t border-slate-800">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <Flame className="w-4 h-4 text-orange-400" />
                  <span>Fire Power (Unlocked)</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <Droplets className="w-4 h-4 text-emerald-400" />
                  <span>Poison Power (Unlocked)</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Sparkles className="w-4 h-4 text-slate-500" />
                  <span>Web Shooter (Level 3)</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Shield className="w-4 h-4 text-slate-500" />
                  <span>Shield Power (Level 4)</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3.5">
              <button
                type="button"
                onClick={() => managerRef.current?.leaveToMainMenu()}
                className="px-6 py-3 rounded-xl bg-[#10203a] hover:bg-[#193056] border border-sky-400/30 text-slate-100 font-semibold text-sm transition-colors cursor-pointer"
              >
                Main Menu
              </button>
              <button
                type="button"
                onClick={() => managerRef.current?.replayLevelKeepingAbilities(2)}
                className="px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
              >
                Replay Level 2 with Poison Power
              </button>
              <button
                type="button"
                onClick={() => managerRef.current?.replayLevelKeepingAbilities(1)}
                className="px-5 py-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 font-semibold text-sm transition-colors cursor-pointer"
              >
                Replay Level 1
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          PAUSE & SETTINGS MENU (ESC)
         =================================================================== */}
      {snapshot.screen === 'PAUSED' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-auto bg-[#040914]/78 p-6">
          {showSettings ? (
            <SettingsPanel
              snapshot={snapshot}
              managerRef={managerRef}
              onClose={() => setShowSettings(false)}
            />
          ) : (
            <div className="w-full max-w-sm rounded-2xl bg-[#0a1324]/96 border border-sky-400/30 p-7 text-center shadow-2xl">
              <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-sky-500/15 border border-sky-400/40 flex items-center justify-center">
                <Pause className="w-5 h-5 text-sky-300" />
              </div>
              <h2 className="font-display text-2xl font-bold text-white tracking-wide mb-1">
                Paused
              </h2>
              <p className="text-xs text-slate-400 mb-6">{snapshot.levelTitle}</p>

              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={() => managerRef.current?.resumeGame()}
                  className="w-full py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={() => managerRef.current?.restartLevel()}
                  className="w-full py-3 rounded-xl bg-[#10203a] hover:bg-[#183056] border border-sky-400/25 text-slate-100 font-semibold text-sm transition-colors cursor-pointer"
                >
                  Restart Level
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="w-full py-3 rounded-xl bg-[#10203a] hover:bg-[#183056] border border-sky-400/25 text-slate-100 font-semibold text-sm transition-colors cursor-pointer"
                >
                  Settings
                </button>
                <button
                  type="button"
                  onClick={() => managerRef.current?.leaveToMainMenu()}
                  className="w-full py-3 rounded-xl bg-transparent hover:bg-red-950/50 border border-slate-700/80 hover:border-red-500/50 text-slate-300 hover:text-red-200 font-semibold text-sm transition-colors cursor-pointer"
                >
                  Leave
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================
          GAME OVER SCREEN
         =================================================================== */}
      {snapshot.screen === 'GAME_OVER' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-auto bg-[#0c0508]/86 p-6">
          <div className="w-full max-w-md rounded-2xl bg-[#140a10]/96 border border-red-500/45 p-8 text-center shadow-2xl">
            <div className="text-xs font-semibold tracking-[0.22em] text-red-400 mb-2">
              DEFEATED
            </div>
            <h2 className="font-display text-4xl font-bold text-white tracking-wide mb-3">
              Game Over
            </h2>
            <p className="text-slate-300 text-sm leading-relaxed mb-7">
              {isLevel5
                ? 'Rimuru was overwhelmed by Veldora (Thunder Dragon). Activate Shield Power (F) before Wing Slam or Storm Apocalypse, sidestep Lightning Breath and Thunder Strike warning circles, slow Veldora with Web Shooter (R), and punish openings with Fire (Q) and Poison (E).'
                : isLevel4
                  ? 'Rimuru was overwhelmed by Orc Lord (Geld). Sidestep his Charging Attack lane, jump or retreat outside his Ground Slam shockwave, slow him with Web Shooter (R), and punish openings with Fire (Q) and Poison (E).'
                  : isLevel3
                    ? 'Rimuru was overwhelmed by the Giant Spider. Strafe its Web Projectiles and Poison Spit, step clear of Venom Bite lunges, and weave Fire Power (Q) with Poison Power (E).'
                    : isLevel2
                      ? 'Rimuru was overwhelmed by the Black Serpent. Sidestep its Poison Spit, leap clear of Body Slams, and weave Fire Power (Q) between strikes.'
                      : 'Rimuru was overwhelmed by the Fire Wolf. Dodge its telegraphed lunges and strike between cooldowns.'}
            </p>
            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => managerRef.current?.restartLevel()}
                className="flex items-center gap-2 px-6 py-3 rounded-xl bg-red-500 hover:bg-red-400 text-white font-bold text-sm transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Restart Level
              </button>
              <button
                type="button"
                onClick={() => managerRef.current?.leaveToMainMenu()}
                className="px-6 py-3 rounded-xl bg-[#1e121a] hover:bg-[#2a1924] border border-slate-700 text-slate-200 font-semibold text-sm transition-colors cursor-pointer"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
