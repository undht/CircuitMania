import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  CornerDownRight,
  GripVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Power,
  Repeat,
  Search,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import {
  ARDUINO_ANALOG_PINS,
  ARDUINO_DIGITAL_PINS,
  ELECTROLAB_LED_CHANNELS,
  formatDurationUs,
  type BlockProgram,
  type DcMotorDir,
  type DigitalLevel,
  type FloatingBlockStack,
  type IotServiceKind,
  type IrProtocolKind,
  type MatrixIconKind,
  type MotorChannel,
  type NeoActionKind,
  type PinModeValue,
  type ProgramBlock,
  type SensorKind,
} from '../hardware/types';
import {
  CATEGORY_BY_ID,
  PALETTE_BY_ID,
  PALETTE_ITEMS,
  TOOLBOX_CATEGORIES,
  appendInsideContainer,
  containsBlockId,
  extractBlockById,
  extractFromFloatingStacks,
  getBlockPalette,
  insertAfterBlock,
  mutateBlockList,
  updateBlockInList,
  type ClickTargetMode,
  type PaletteItem,
  type SectionKey,
  type ToolboxCatId,
} from './blockCatalog';
import { createUniqueBlockId, useCircuitStore } from './useCircuitStore';

type DragPayload =
  | { kind: 'template'; id: string }
  | { kind: 'existing'; id: string; isFloating: boolean; offsetX: number; offsetY: number };

interface PuzzleBlockProps {
  block: ProgramBlock;
  isFloating?: boolean;
  activeBlockId: string | null;
  activeBadgeText: string | null;
  isDraggingActive: boolean;
  onStartDragExisting: (blockId: string, isFloating: boolean, offsetX: number, offsetY: number) => void;
  onDropAfter: (targetBlockId: string, targetIsFloating: boolean) => void;
  onDropIntoBranch: (containerId: string, branch: 'body' | 'then' | 'else', targetIsFloating: boolean) => void;
  onUpdate: (id: string, fn: (b: ProgramBlock) => ProgramBlock) => void;
  onMutate: (id: string, action: 'delete' | 'up' | 'down' | 'duplicate') => void;
  onDetachToCanvas?: (id: string) => void;
  onAttachToLoop?: (id: string) => void;
  onJumpToBlock: (id: string) => void;
  onAddNested: (containerId: string, branch: 'body' | 'then' | 'else', newBlock: ProgramBlock) => void;
  isFirst: boolean;
  isLast: boolean;
}

const PuzzleBlock: React.FC<PuzzleBlockProps> = React.memo(function PuzzleBlock({
  block,
  isFloating = false,
  activeBlockId,
  activeBadgeText,
  isDraggingActive,
  onStartDragExisting,
  onDropAfter,
  onDropIntoBranch,
  onUpdate,
  onMutate,
  onDetachToCanvas,
  onAttachToLoop,
  onJumpToBlock,
  onAddNested,
  isFirst,
  isLast,
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [dropHover, setDropHover] = useState(false);
  const [branchHover, setBranchHover] = useState<'body' | 'then' | 'else' | null>(null);

  const isActive = !isFloating && activeBlockId === block.id;
  const palette = getBlockPalette(block);

  useEffect(() => {
    if (isActive && rowRef.current) {
      rowRef.current.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  }, [isActive]);

  const stopProp = (e: React.SyntheticEvent) => e.stopPropagation();

  const renderBlockContent = () => {
    switch (block.kind) {
      case 'pinMode':
        return (
          <>
            <span>set pin</span>
            <select
              aria-label={`Pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'pinMode' ? { ...b, pin: e.target.value } : b))
              }
              className="sb-slot-pill cursor-pointer"
            >
              {ARDUINO_DIGITAL_PINS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
              {!ARDUINO_DIGITAL_PINS.includes(block.pin) && (
                <option value={block.pin}>{block.pin}</option>
              )}
            </select>
            <span>as</span>
            <select
              aria-label={`Pin mode for ${block.id}`}
              value={block.mode}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'pinMode' ? { ...b, mode: e.target.value as PinModeValue } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="OUTPUT">OUTPUT</option>
              <option value="INPUT">INPUT</option>
              <option value="INPUT_PULLUP">INPUT_PULLUP</option>
            </select>
          </>
        );

      case 'digitalWrite':
        return (
          <>
            <span>write pin</span>
            <select
              aria-label={`Pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'digitalWrite' ? { ...b, pin: e.target.value } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              {ARDUINO_DIGITAL_PINS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
              {!ARDUINO_DIGITAL_PINS.includes(block.pin) && (
                <option value={block.pin}>{block.pin}</option>
              )}
            </select>
            <span>to</span>
            <select
              aria-label={`Level for ${block.id}`}
              value={block.value}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'digitalWrite' ? { ...b, value: e.target.value as DigitalLevel } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="HIGH">HIGH (5V)</option>
              <option value="LOW">LOW (0V)</option>
            </select>
          </>
        );

      case 'analogWrite':
        return (
          <>
            <span>set PWM</span>
            <select
              aria-label={`PWM pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'analogWrite' ? { ...b, pin: e.target.value } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              {['3', '5', '6', '9', '10', '11'].map((p) => (
                <option key={p} value={p}>
                  D{p}~
                </option>
              ))}
              {!['3', '5', '6', '9', '10', '11'].includes(block.pin) && (
                <option value={block.pin}>{block.pin}</option>
              )}
            </select>
            <span>to</span>
            <input
              aria-label={`PWM duty for ${block.id}`}
              value={block.value}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'analogWrite' ? { ...b, value: e.target.value } : b
                )
              }
              className="sb-slot-pill w-14 text-center tabular-nums"
            />
          </>
        );

      case 'analogRead':
        return (
          <>
            <span>analogRead</span>
            <select
              aria-label={`Analog pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'analogRead' ? { ...b, pin: e.target.value } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              {ARDUINO_ANALOG_PINS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <span>→</span>
            <input
              aria-label={`Variable for ${block.id}`}
              value={block.varName}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'analogRead' ? { ...b, varName: e.target.value } : b
                )
              }
              className="sb-slot-pill w-20"
            />
          </>
        );

      case 'digitalRead':
        return (
          <>
            <span>digitalRead</span>
            <select
              aria-label={`Digital read pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'digitalRead' ? { ...b, pin: e.target.value } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              {ARDUINO_DIGITAL_PINS.map((p) => (
                <option key={p} value={p}>
                  D{p}
                </option>
              ))}
            </select>
            <span>→</span>
            <input
              aria-label={`Variable for ${block.id}`}
              value={block.varName}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'digitalRead' ? { ...b, varName: e.target.value } : b
                )
              }
              className="sb-slot-pill w-20"
            />
          </>
        );

      case 'pulseInRead':
        return (
          <>
            <span>pulseIn</span>
            <input
              aria-label={`PulseIn pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'pulseInRead' ? { ...b, pin: e.target.value } : b))
              }
              className="sb-slot-pill w-10 text-center"
            />
            <select
              aria-label={`PulseIn state for ${block.id}`}
              value={block.state}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'pulseInRead' ? { ...b, state: e.target.value as DigitalLevel } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="HIGH">HIGH</option>
              <option value="LOW">LOW</option>
            </select>
            <span>→</span>
            <input
              aria-label={`PulseIn variable for ${block.id}`}
              value={block.varName}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'pulseInRead' ? { ...b, varName: e.target.value } : b))
              }
              className="sb-slot-pill w-16"
            />
          </>
        );

      case 'delay':
        return (
          <>
            <span>wait</span>
            <input
              aria-label={`Delay ms for ${block.id}`}
              value={block.ms}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'delay' ? { ...b, ms: e.target.value } : b))
              }
              className="sb-slot-pill w-16 text-center tabular-nums"
            />
            <span>ms</span>
          </>
        );

      case 'delayMicroseconds':
        return (
          <>
            <span>wait</span>
            <input
              aria-label={`Delay microseconds for ${block.id}`}
              value={block.us}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'delayMicroseconds' ? { ...b, us: e.target.value } : b
                )
              }
              className="sb-slot-pill w-16 text-center tabular-nums"
            />
            <span>µs</span>
          </>
        );

      case 'waitForever':
        return <span>wait forever (END)</span>;

      case 'tone':
        return (
          <>
            <span>Buzzer D</span>
            <input
              aria-label={`Tone pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'tone' ? { ...b, pin: e.target.value } : b))
              }
              className="sb-slot-pill w-10 text-center"
            />
            <input
              aria-label={`Tone frequency for ${block.id}`}
              value={block.freq}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'tone' ? { ...b, freq: e.target.value } : b))
              }
              className="sb-slot-pill w-14 text-center tabular-nums"
            />
            <span>Hz</span>
            <input
              aria-label={`Tone duration for ${block.id}`}
              value={block.duration}
              placeholder="ms"
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'tone' ? { ...b, duration: e.target.value } : b
                )
              }
              className="sb-slot-pill w-12 text-center tabular-nums"
            />
            <span>ms</span>
          </>
        );

      case 'noTone':
        return (
          <>
            <span>stop buzzer D</span>
            <input
              aria-label={`noTone pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'noTone' ? { ...b, pin: e.target.value } : b))
              }
              className="sb-slot-pill w-10 text-center"
            />
          </>
        );

      case 'rgbLed':
        return (
          <>
            <span>RGB LED</span>
            <span>R</span>
            <input
              aria-label={`RGB red for ${block.id}`}
              value={block.r}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'rgbLed' ? { ...b, r: e.target.value } : b))}
              className="sb-slot-pill w-11 text-center tabular-nums"
            />
            <span>G</span>
            <input
              aria-label={`RGB green for ${block.id}`}
              value={block.g}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'rgbLed' ? { ...b, g: e.target.value } : b))}
              className="sb-slot-pill w-11 text-center tabular-nums"
            />
            <span>B</span>
            <input
              aria-label={`RGB blue for ${block.id}`}
              value={block.b}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'rgbLed' ? { ...b, b: e.target.value } : b))}
              className="sb-slot-pill w-11 text-center tabular-nums"
            />
          </>
        );

      case 'servoWrite':
        return (
          <>
            <span>Servo D</span>
            <input
              aria-label={`Servo pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'servoWrite' ? { ...b, pin: e.target.value } : b
                )
              }
              className="sb-slot-pill w-10 text-center"
            />
            <span>angle</span>
            <input
              aria-label={`Servo angle for ${block.id}`}
              value={block.angle}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'servoWrite' ? { ...b, angle: e.target.value } : b
                )
              }
              className="sb-slot-pill w-14 text-center tabular-nums"
            />
            <span>°</span>
          </>
        );

      case 'dcMotor':
        return (
          <>
            <span>DC Motor #</span>
            <select
              aria-label={`DC motor channel for ${block.id}`}
              value={block.channel}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'dcMotor' ? { ...b, channel: e.target.value } : b))}
              className="sb-slot-pill cursor-pointer"
            >
              <option value="1">1</option>
              <option value="2">2</option>
            </select>
            <select
              aria-label={`DC motor direction for ${block.id}`}
              value={block.dir}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'dcMotor' ? { ...b, dir: e.target.value as DcMotorDir } : b))
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="FWD">FWD</option>
              <option value="REV">REV</option>
              <option value="STOP">STOP</option>
            </select>
            <span>PWM</span>
            <input
              aria-label={`DC motor speed for ${block.id}`}
              value={block.speed}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'dcMotor' ? { ...b, speed: e.target.value } : b))}
              className="sb-slot-pill w-14 text-center tabular-nums"
            />
          </>
        );

      case 'stepperMove':
        return (
          <>
            <span>Stepper #</span>
            <input
              aria-label={`Stepper index for ${block.id}`}
              value={block.motor}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'stepperMove' ? { ...b, motor: e.target.value } : b))}
              className="sb-slot-pill w-9 text-center"
            />
            <input
              aria-label={`Stepper RPM for ${block.id}`}
              value={block.rpm}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'stepperMove' ? { ...b, rpm: e.target.value } : b))}
              className="sb-slot-pill w-12 text-center tabular-nums"
            />
            <span>rpm</span>
            <input
              aria-label={`Stepper steps for ${block.id}`}
              value={block.steps}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'stepperMove' ? { ...b, steps: e.target.value } : b))}
              className="sb-slot-pill w-14 text-center tabular-nums"
            />
            <span>steps</span>
          </>
        );

      case 'serialBegin':
        return (
          <>
            <span>Serial start</span>
            <select
              aria-label={`Baud rate for ${block.id}`}
              value={block.baud}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'serialBegin' ? { ...b, baud: e.target.value } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="9600">9600</option>
              <option value="57600">57600</option>
              <option value="115200">115200</option>
            </select>
            <span>bps</span>
          </>
        );

      case 'serialPrint':
        return (
          <>
            <span>Serial {block.newline ? 'println' : 'print'}</span>
            <input
              aria-label={`Serial print value for ${block.id}`}
              value={block.value}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'serialPrint' ? { ...b, value: e.target.value } : b
                )
              }
              className="sb-slot-pill min-w-[7rem] max-w-[14rem]"
            />
          </>
        );

      case 'serialWrite':
        return (
          <>
            <span>Serial send byte</span>
            <input
              aria-label={`Serial byte for ${block.id}`}
              value={block.byteVal}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'serialWrite' ? { ...b, byteVal: e.target.value } : b))
              }
              className="sb-slot-pill w-14 text-center tabular-nums"
            />
          </>
        );

      case 'varDecl':
        return (
          <>
            <span>make {block.varType}</span>
            <input
              aria-label={`Variable name for ${block.id}`}
              value={block.name}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'varDecl' ? { ...b, name: e.target.value } : b
                )
              }
              className="sb-slot-pill w-20"
            />
            <span>=</span>
            <input
              aria-label={`Variable expression for ${block.id}`}
              value={block.expr}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'varDecl' ? { ...b, expr: e.target.value } : b
                )
              }
              className="sb-slot-pill w-24"
            />
          </>
        );

      case 'varStringDecl':
        return (
          <>
            <span>String</span>
            <input
              aria-label={`String variable name for ${block.id}`}
              value={block.name}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'varStringDecl' ? { ...b, name: e.target.value } : b))
              }
              className="sb-slot-pill w-16"
            />
            <span>= &ldquo;</span>
            <input
              aria-label={`String value for ${block.id}`}
              value={block.value}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'varStringDecl' ? { ...b, value: e.target.value } : b))
              }
              className="sb-slot-pill w-24"
            />
            <span>&rdquo;</span>
          </>
        );

      case 'varAssign':
        return (
          <>
            <span>set</span>
            <input
              aria-label={`Assign variable for ${block.id}`}
              value={block.name}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'varAssign' ? { ...b, name: e.target.value } : b
                )
              }
              className="sb-slot-pill w-20"
            />
            <span>=</span>
            <input
              aria-label={`Assign expression for ${block.id}`}
              value={block.expr}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'varAssign' ? { ...b, expr: e.target.value } : b
                )
              }
              className="sb-slot-pill w-24"
            />
          </>
        );

      case 'changeVar':
        return (
          <>
            <span>change</span>
            <input
              aria-label={`Change variable for ${block.id}`}
              value={block.name}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'changeVar' ? { ...b, name: e.target.value } : b))
              }
              className="sb-slot-pill w-16"
            />
            <span>by</span>
            <input
              aria-label={`Delta for ${block.id}`}
              value={block.delta}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'changeVar' ? { ...b, delta: e.target.value } : b))
              }
              className="sb-slot-pill w-12 text-center tabular-nums"
            />
          </>
        );

      case 'mathMap':
        return (
          <>
            <span>map</span>
            <input
              aria-label={`Map input for ${block.id}`}
              value={block.value}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'mathMap' ? { ...b, value: e.target.value } : b))}
              className="sb-slot-pill w-16"
            />
            <span>[</span>
            <input
              aria-label={`Map outMin for ${block.id}`}
              value={block.outMin}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'mathMap' ? { ...b, outMin: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
            <span>..</span>
            <input
              aria-label={`Map outMax for ${block.id}`}
              value={block.outMax}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'mathMap' ? { ...b, outMax: e.target.value } : b))}
              className="sb-slot-pill w-12 text-center"
            />
            <span>] →</span>
            <input
              aria-label={`Map var for ${block.id}`}
              value={block.varName}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'mathMap' ? { ...b, varName: e.target.value } : b))}
              className="sb-slot-pill w-16"
            />
          </>
        );

      case 'mathRandom':
        return (
          <>
            <span>random</span>
            <input
              aria-label={`Random min for ${block.id}`}
              value={block.min}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'mathRandom' ? { ...b, min: e.target.value } : b))}
              className="sb-slot-pill w-12 text-center tabular-nums"
            />
            <span>to</span>
            <input
              aria-label={`Random max for ${block.id}`}
              value={block.max}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'mathRandom' ? { ...b, max: e.target.value } : b))}
              className="sb-slot-pill w-12 text-center tabular-nums"
            />
            <span>→</span>
            <input
              aria-label={`Random var for ${block.id}`}
              value={block.varName}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'mathRandom' ? { ...b, varName: e.target.value } : b))}
              className="sb-slot-pill w-14"
            />
          </>
        );

      case 'sensorRead':
        return (
          <>
            <select
              aria-label={`Sensor kind for ${block.id}`}
              value={block.sensor}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'sensorRead' ? { ...b, sensor: e.target.value as SensorKind } : b))
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="ultrasonic">Ultrasonic</option>
              <option value="dhtTemp">DHT Temp</option>
              <option value="dhtHum">DHT Humid</option>
              <option value="light">Light LDR</option>
              <option value="pot">Potentiometer</option>
              <option value="sound">Microphone</option>
              <option value="button">Pushbutton</option>
              <option value="tilt">Tilt</option>
            </select>
            <span>pin</span>
            <input
              aria-label={`Sensor pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'sensorRead' ? { ...b, pin: e.target.value } : b))}
              className="sb-slot-pill w-11 text-center"
            />
            <span>→</span>
            <input
              aria-label={`Sensor variable for ${block.id}`}
              value={block.varName}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'sensorRead' ? { ...b, varName: e.target.value } : b))}
              className="sb-slot-pill w-16"
            />
          </>
        );

      case 'lcdInit':
        return (
          <>
            <span>LCD I2C Init</span>
            <input
              aria-label={`LCD cols for ${block.id}`}
              value={block.cols}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'lcdInit' ? { ...b, cols: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
            <span>×</span>
            <input
              aria-label={`LCD rows for ${block.id}`}
              value={block.rows}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'lcdInit' ? { ...b, rows: e.target.value } : b))}
              className="sb-slot-pill w-9 text-center"
            />
            <input
              aria-label={`LCD addr for ${block.id}`}
              value={block.addr}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'lcdInit' ? { ...b, addr: e.target.value } : b))}
              className="sb-slot-pill w-14 text-center"
            />
          </>
        );

      case 'lcdPrint':
        return (
          <>
            <span>LCD print</span>
            <span>c:</span>
            <input
              aria-label={`LCD col for ${block.id}`}
              value={block.col}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'lcdPrint' ? { ...b, col: e.target.value } : b))}
              className="sb-slot-pill w-9 text-center"
            />
            <span>r:</span>
            <input
              aria-label={`LCD row for ${block.id}`}
              value={block.row}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'lcdPrint' ? { ...b, row: e.target.value } : b))}
              className="sb-slot-pill w-9 text-center"
            />
            <input
              aria-label={`LCD text for ${block.id}`}
              value={block.text}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'lcdPrint' ? { ...b, text: e.target.value } : b))}
              className="sb-slot-pill w-24"
            />
          </>
        );

      case 'lcdClear':
        return <span>LCD clear display</span>;

      case 'matrixInit':
        return (
          <>
            <span>Matrix 8×8 Init I2C</span>
            <input
              aria-label={`Matrix addr for ${block.id}`}
              value={block.addr}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'matrixInit' ? { ...b, addr: e.target.value } : b))}
              className="sb-slot-pill w-14 text-center"
            />
          </>
        );

      case 'matrixPixel':
        return (
          <>
            <span>Matrix pixel</span>
            <span>x</span>
            <input
              aria-label={`Matrix x for ${block.id}`}
              value={block.x}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'matrixPixel' ? { ...b, x: e.target.value } : b))}
              className="sb-slot-pill w-9 text-center"
            />
            <span>y</span>
            <input
              aria-label={`Matrix y for ${block.id}`}
              value={block.y}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'matrixPixel' ? { ...b, y: e.target.value } : b))}
              className="sb-slot-pill w-9 text-center"
            />
            <select
              aria-label={`Matrix state for ${block.id}`}
              value={block.state}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'matrixPixel' ? { ...b, state: e.target.value as DigitalLevel } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="HIGH">ON</option>
              <option value="LOW">OFF</option>
            </select>
          </>
        );

      case 'matrixIcon':
        return (
          <>
            <span>Matrix 8×8 icon</span>
            <select
              aria-label={`Matrix icon for ${block.id}`}
              value={block.icon}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'matrixIcon' ? { ...b, icon: e.target.value as MatrixIconKind } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="heart">Heart</option>
              <option value="smile">Smile</option>
              <option value="arrow">Arrow</option>
              <option value="clear">Clear</option>
            </select>
          </>
        );

      case 'neoInit':
        return (
          <>
            <span>NeoPixel Init pin D</span>
            <input
              aria-label={`NeoPixel pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'neoInit' ? { ...b, pin: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
            <span>LEDs</span>
            <input
              aria-label={`NeoPixel count for ${block.id}`}
              value={block.count}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'neoInit' ? { ...b, count: e.target.value } : b))}
              className="sb-slot-pill w-11 text-center"
            />
          </>
        );

      case 'neoSet':
        return (
          <>
            <span>NeoPixel #</span>
            <input
              aria-label={`NeoPixel index for ${block.id}`}
              value={block.index}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'neoSet' ? { ...b, index: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
            <span>RGB</span>
            <input
              aria-label={`Neo R for ${block.id}`}
              value={block.r}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'neoSet' ? { ...b, r: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
            <input
              aria-label={`Neo G for ${block.id}`}
              value={block.g}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'neoSet' ? { ...b, g: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
            <input
              aria-label={`Neo B for ${block.id}`}
              value={block.b}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'neoSet' ? { ...b, b: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
          </>
        );

      case 'neoShow':
        return (
          <>
            <span>NeoPixel</span>
            <select
              aria-label={`NeoPixel action for ${block.id}`}
              value={block.action}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'neoShow' ? { ...b, action: e.target.value as NeoActionKind } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="show">show()</option>
              <option value="clear">clear()</option>
              <option value="rainbow">rainbow()</option>
            </select>
          </>
        );

      case 'rtcSet':
        return (
          <>
            <span>RTC Clock</span>
            <input
              aria-label={`RTC hour for ${block.id}`}
              value={block.hour}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'rtcSet' ? { ...b, hour: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
            <span>:</span>
            <input
              aria-label={`RTC minute for ${block.id}`}
              value={block.minute}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'rtcSet' ? { ...b, minute: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
            <span>:</span>
            <input
              aria-label={`RTC second for ${block.id}`}
              value={block.second}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'rtcSet' ? { ...b, second: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
          </>
        );

      case 'sdWrite':
        return (
          <>
            <span>SD write</span>
            <input
              aria-label={`SD filename for ${block.id}`}
              value={block.file}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'sdWrite' ? { ...b, file: e.target.value } : b))}
              className="sb-slot-pill w-20"
            />
            <input
              aria-label={`SD payload for ${block.id}`}
              value={block.text}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'sdWrite' ? { ...b, text: e.target.value } : b))}
              className="sb-slot-pill w-24"
            />
          </>
        );

      case 'btInit':
        return (
          <>
            <span>Bluetooth Init RX</span>
            <input
              aria-label={`BT RX for ${block.id}`}
              value={block.rx}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'btInit' ? { ...b, rx: e.target.value } : b))}
              className="sb-slot-pill w-9 text-center"
            />
            <span>TX</span>
            <input
              aria-label={`BT TX for ${block.id}`}
              value={block.tx}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'btInit' ? { ...b, tx: e.target.value } : b))}
              className="sb-slot-pill w-9 text-center"
            />
            <select
              aria-label={`BT baud for ${block.id}`}
              value={block.baud}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'btInit' ? { ...b, baud: e.target.value } : b))}
              className="sb-slot-pill cursor-pointer"
            >
              <option value="9600">9600</option>
              <option value="38400">38400</option>
              <option value="115200">115200</option>
            </select>
          </>
        );

      case 'btSend':
        return (
          <>
            <span>Bluetooth send</span>
            <input
              aria-label={`BT text for ${block.id}`}
              value={block.text}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'btSend' ? { ...b, text: e.target.value } : b))}
              className="sb-slot-pill w-28"
            />
          </>
        );

      case 'wifiConnect':
        return (
          <>
            <span>WiFi SSID</span>
            <input
              aria-label={`WiFi SSID for ${block.id}`}
              value={block.ssid}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'wifiConnect' ? { ...b, ssid: e.target.value } : b))}
              className="sb-slot-pill w-20"
            />
            <span>pass</span>
            <input
              aria-label={`WiFi pass for ${block.id}`}
              value={block.pass}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'wifiConnect' ? { ...b, pass: e.target.value } : b))}
              className="sb-slot-pill w-20"
            />
          </>
        );

      case 'iotSend':
        return (
          <>
            <span>IoT</span>
            <select
              aria-label={`IoT service for ${block.id}`}
              value={block.service}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'iotSend' ? { ...b, service: e.target.value as IotServiceKind } : b))
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="ThingSpeak">ThingSpeak</option>
              <option value="IFTTT">IFTTT</option>
              <option value="Thinger">Thinger</option>
            </select>
            <input
              aria-label={`IoT field for ${block.id}`}
              value={block.field}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'iotSend' ? { ...b, field: e.target.value } : b))}
              className="sb-slot-pill w-16"
            />
            <input
              aria-label={`IoT value for ${block.id}`}
              value={block.value}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'iotSend' ? { ...b, value: e.target.value } : b))}
              className="sb-slot-pill w-20"
            />
          </>
        );

      case 'irSend':
        return (
          <>
            <span>IR Emit D</span>
            <input
              aria-label={`IR pin for ${block.id}`}
              value={block.pin}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'irSend' ? { ...b, pin: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
            <select
              aria-label={`IR protocol for ${block.id}`}
              value={block.protocol}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'irSend' ? { ...b, protocol: e.target.value as IrProtocolKind } : b))
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="NEC">NEC</option>
              <option value="RC5">RC5</option>
              <option value="SONY">SONY</option>
            </select>
            <input
              aria-label={`IR code for ${block.id}`}
              value={block.code}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'irSend' ? { ...b, code: e.target.value } : b))}
              className="sb-slot-pill w-20 text-center tabular-nums"
            />
          </>
        );

      case 'funcCall':
        return (
          <>
            <span>call</span>
            <input
              aria-label={`Function name for ${block.id}`}
              value={block.name}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'funcCall' ? { ...b, name: e.target.value } : b))}
              className="sb-slot-pill w-24"
            />
            <span>(</span>
            <input
              aria-label={`Function args for ${block.id}`}
              value={block.args}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'funcCall' ? { ...b, args: e.target.value } : b))}
              className="sb-slot-pill w-16"
            />
            <span>)</span>
          </>
        );

      case 'elLed':
        return (
          <>
            <span>LED bank</span>
            <input
              aria-label={`ElectroLab LED channel for ${block.id}`}
              value={block.channel}
              list="el-led-channels"
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'elLed' ? { ...b, channel: e.target.value } : b
                )
              }
              className="sb-slot-pill w-12 text-center"
            />
            <span>→</span>
            <select
              aria-label={`ElectroLab LED state for ${block.id}`}
              value={block.state}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'elLed' ? { ...b, state: e.target.value as DigitalLevel } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="HIGH">ON</option>
              <option value="LOW">OFF</option>
            </select>
          </>
        );

      case 'elMotor':
        return (
          <>
            <span>Motor</span>
            <select
              aria-label={`Motor channel for ${block.id}`}
              value={block.channel}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'elMotor' ? { ...b, channel: e.target.value as MotorChannel } : b
                )
              }
              className="sb-slot-pill cursor-pointer"
            >
              <option value="M1">M1</option>
              <option value="M2">M2</option>
            </select>
            <span>speed</span>
            <input
              aria-label={`Motor speed for ${block.id}`}
              value={block.speed}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'elMotor' ? { ...b, speed: e.target.value } : b
                )
              }
              className="sb-slot-pill w-24 text-center"
            />
          </>
        );

      case 'elSevenSeg':
        return (
          <>
            <span>7-Segment show</span>
            <input
              aria-label={`7-Segment value for ${block.id}`}
              value={block.value}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'elSevenSeg' ? { ...b, value: e.target.value } : b
                )
              }
              className="sb-slot-pill w-14 text-center"
            />
          </>
        );

      case 'repeat':
        return (
          <>
            <span>repeat</span>
            <input
              aria-label={`Repeat count for ${block.id}`}
              value={block.count}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'repeat' ? { ...b, count: e.target.value } : b
                )
              }
              className="sb-slot-pill w-12 text-center tabular-nums"
            />
            <span>times with</span>
            <input
              aria-label={`Loop variable for ${block.id}`}
              value={block.varName}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'repeat' ? { ...b, varName: e.target.value } : b
                )
              }
              className="sb-slot-pill w-11 text-center"
            />
          </>
        );

      case 'countLoop':
        return (
          <>
            <span>count</span>
            <input
              aria-label={`Count var for ${block.id}`}
              value={block.varName}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'countLoop' ? { ...b, varName: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center"
            />
            <span>from</span>
            <input
              aria-label={`Count from for ${block.id}`}
              value={block.from}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'countLoop' ? { ...b, from: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center tabular-nums"
            />
            <span>to</span>
            <input
              aria-label={`Count to for ${block.id}`}
              value={block.to}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'countLoop' ? { ...b, to: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center tabular-nums"
            />
            <span>by</span>
            <input
              aria-label={`Count step for ${block.id}`}
              value={block.step}
              onClick={stopProp}
              onChange={(e) => onUpdate(block.id, (b) => (b.kind === 'countLoop' ? { ...b, step: e.target.value } : b))}
              className="sb-slot-pill w-10 text-center tabular-nums"
            />
          </>
        );

      case 'whileLoop':
        return (
          <>
            <span>repeat while</span>
            <input
              aria-label={`While condition for ${block.id}`}
              value={block.condition}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) => (b.kind === 'whileLoop' ? { ...b, condition: e.target.value } : b))
              }
              className="sb-slot-bool min-w-[7rem] max-w-[13rem]"
            />
          </>
        );

      case 'ifElse':
        return (
          <>
            <span>if</span>
            <input
              aria-label={`If condition for ${block.id}`}
              value={block.condition}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'ifElse' ? { ...b, condition: e.target.value } : b
                )
              }
              className="sb-slot-bool min-w-[7.5rem] max-w-[13.5rem]"
            />
            <span>do</span>
          </>
        );

      case 'rawCode':
        return (
          <>
            <span>C++</span>
            <input
              aria-label={`Raw C++ statement for ${block.id}`}
              value={block.code}
              onClick={stopProp}
              onChange={(e) =>
                onUpdate(block.id, (b) =>
                  b.kind === 'rawCode' ? { ...b, code: e.target.value } : b
                )
              }
              className="sb-slot-pill flex-1"
            />
          </>
        );
    }
  };

  const hasSingleMouth = block.kind === 'repeat' || block.kind === 'countLoop' || block.kind === 'whileLoop';

  return (
    <div
      ref={rowRef}
      draggable
      onDragStart={(e) => {
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const offsetY = e.clientY - rect.top;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', block.id);
        onStartDragExisting(block.id, isFloating, offsetX, offsetY);
      }}
      onDragOver={(e) => {
        if (!isDraggingActive) return;
        e.preventDefault();
        e.stopPropagation();
        setDropHover(true);
      }}
      onDragLeave={() => setDropHover(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDropHover(false);
        onDropAfter(block.id, isFloating);
      }}
      className="relative group -mt-[5px] first:mt-0"
    >
      {/* Active step execution triangle indicator */}
      {isActive && (
        <span
          aria-hidden="true"
          className="absolute -left-5 top-3 text-amber-500 flex items-center z-20"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
        </span>
      )}

      {/* Authentic Concave Top-Notch + Protruding Bottom-Tab Puzzle Block */}
      <div
        onClick={() => {
          if (!isFloating) onJumpToBlock(block.id);
        }}
        className={`sb-puzzle-wrap text-white text-xs font-semibold cursor-pointer select-none ${
          isActive ? 'sb-active-exec' : ''
        }`}
      >
        {/* Background clipped border & fill layers (unclipped foreground so selects never clip!) */}
        <div
          className="sb-puzzle-border"
          style={{ backgroundColor: isActive ? '#facc15' : palette.border }}
        />
        <div
          className="sb-puzzle-fill"
          style={{ backgroundColor: palette.color, inset: isActive ? '2px' : '1px' }}
        />

        {/* Unclipped Foreground Row */}
        <div className="relative z-10 flex items-center gap-1.5 px-2.5 py-2 flex-wrap">
          <span
            aria-hidden="true"
            className="text-white/65 group-hover:text-white cursor-grab active:cursor-grabbing shrink-0 transition-colors"
            title="Drag anywhere on canvas, snap to another block, or drop in trash"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </span>

          <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
            {renderBlockContent()}
          </div>

          {isActive && activeBadgeText && (
            <span className="px-2 py-0.5 rounded-full bg-black/30 text-yellow-200 font-code text-[10px] font-bold tabular-nums whitespace-nowrap shrink-0">
              {activeBadgeText}
            </span>
          )}

          {/* Hover utility bar — floats cleanly without wrapping text */}
          <div
            className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded px-1 py-0.5 bg-black/55 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto transition-opacity z-20"
            onClick={stopProp}
          >
            {isFloating && onAttachToLoop && (
              <button
                type="button"
                onClick={() => onAttachToLoop(block.id)}
                title="Snap into loop()"
                aria-label={`Snap ${block.kind} into loop`}
                className="p-1 rounded hover:bg-white/20 text-emerald-300"
              >
                <CornerDownRight className="w-3 h-3" />
              </button>
            )}
            {!isFloating && onDetachToCanvas && (
              <button
                type="button"
                onClick={() => onDetachToCanvas(block.id)}
                title="Detach freely onto canvas"
                aria-label={`Detach ${block.kind} block`}
                className="p-1 rounded hover:bg-white/20"
              >
                <Unlink className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              disabled={isFirst}
              onClick={() => onMutate(block.id, 'up')}
              aria-label={`Move ${block.kind} block up`}
              className="p-1 rounded hover:bg-white/20 disabled:opacity-30"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={isLast}
              onClick={() => onMutate(block.id, 'down')}
              aria-label={`Move ${block.kind} block down`}
              className="p-1 rounded hover:bg-white/20 disabled:opacity-30"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onMutate(block.id, 'duplicate')}
              aria-label={`Duplicate ${block.kind} block`}
              className="p-1 rounded hover:bg-white/20"
            >
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onMutate(block.id, 'delete')}
              aria-label={`Delete ${block.kind} block`}
              className="p-1 rounded hover:bg-white/25"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Single C-Block Mouth for Repeat / Count / While */}
        {hasSingleMouth && (
          <div className="relative z-10 pl-4 pr-0.5 pb-2" onClick={stopProp}>
            <div
              onDragOver={(e) => {
                if (!isDraggingActive) return;
                e.preventDefault();
                e.stopPropagation();
                setBranchHover('body');
              }}
              onDragLeave={() => setBranchHover(null)}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setBranchHover(null);
                onDropIntoBranch(block.id, 'body', isFloating);
              }}
              className={`relative rounded-l-md pt-2 pb-1.5 pl-2 pr-1.5 flex flex-col border-l border-y ${
                branchHover === 'body' ? 'ring-2 ring-yellow-300' : ''
              }`}
              style={{
                backgroundColor: 'var(--bg-stage)',
                borderColor: palette.border,
              }}
            >
              <div className="sb-mouth-tab" style={{ backgroundColor: palette.color }} />
              {block.body.length === 0 ? (
                <div className="text-[11px] text-muted py-1.5 px-2">
                  Drop blocks inside loop
                </div>
              ) : (
                block.body.map((child, idx) => {
                  const childHasActive = Boolean(
                    !isFloating && activeBlockId && containsBlockId(child, activeBlockId)
                  );
                  return (
                    <PuzzleBlock
                      key={child.id}
                      block={child}
                      isFloating={isFloating}
                      activeBlockId={childHasActive ? activeBlockId : null}
                      activeBadgeText={childHasActive ? activeBadgeText : null}
                      isDraggingActive={isDraggingActive}
                      onStartDragExisting={onStartDragExisting}
                      onDropAfter={onDropAfter}
                      onDropIntoBranch={onDropIntoBranch}
                      onUpdate={onUpdate}
                      onMutate={onMutate}
                      onDetachToCanvas={onDetachToCanvas}
                      onAttachToLoop={onAttachToLoop}
                      onJumpToBlock={onJumpToBlock}
                      onAddNested={onAddNested}
                      isFirst={idx === 0}
                      isLast={idx === block.body.length - 1}
                    />
                  );
                })
              )}
              <button
                type="button"
                onClick={() =>
                  onAddNested(block.id, 'body', {
                    id: createUniqueBlockId('dl'),
                    kind: 'delay',
                    ms: '200',
                  })
                }
                className="self-start mt-1.5 text-[11px] font-medium text-secondary hover:text-primary inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-hover"
              >
                <Plus className="w-3 h-3" />
                <span>Add block inside</span>
              </button>
            </div>
          </div>
        )}

        {/* Dual C-Block Mouth for If / Else */}
        {block.kind === 'ifElse' && (
          <div className="relative z-10 pl-4 pr-0.5 pb-2 flex flex-col" onClick={stopProp}>
            <div
              onDragOver={(e) => {
                if (!isDraggingActive) return;
                e.preventDefault();
                e.stopPropagation();
                setBranchHover('then');
              }}
              onDragLeave={() => setBranchHover(null)}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setBranchHover(null);
                onDropIntoBranch(block.id, 'then', isFloating);
              }}
              className={`relative rounded-l-md pt-2 pb-1.5 pl-2 pr-1.5 flex flex-col border-l border-y ${
                branchHover === 'then' ? 'ring-2 ring-yellow-300' : ''
              }`}
              style={{
                backgroundColor: 'var(--bg-stage)',
                borderColor: palette.border,
              }}
            >
              <div className="sb-mouth-tab" style={{ backgroundColor: palette.color }} />
              {block.thenBody.length === 0 ? (
                <div className="text-[11px] text-muted py-1 px-2">Drop blocks for then</div>
              ) : (
                block.thenBody.map((child, idx) => {
                  const childHasActive = Boolean(
                    !isFloating && activeBlockId && containsBlockId(child, activeBlockId)
                  );
                  return (
                    <PuzzleBlock
                      key={child.id}
                      block={child}
                      isFloating={isFloating}
                      activeBlockId={childHasActive ? activeBlockId : null}
                      activeBadgeText={childHasActive ? activeBadgeText : null}
                      isDraggingActive={isDraggingActive}
                      onStartDragExisting={onStartDragExisting}
                      onDropAfter={onDropAfter}
                      onDropIntoBranch={onDropIntoBranch}
                      onUpdate={onUpdate}
                      onMutate={onMutate}
                      onDetachToCanvas={onDetachToCanvas}
                      onAttachToLoop={onAttachToLoop}
                      onJumpToBlock={onJumpToBlock}
                      onAddNested={onAddNested}
                      isFirst={idx === 0}
                      isLast={idx === block.thenBody.length - 1}
                    />
                  );
                })
              )}
              <button
                type="button"
                onClick={() =>
                  onAddNested(block.id, 'then', {
                    id: createUniqueBlockId('dw'),
                    kind: 'digitalWrite',
                    pin: '13',
                    value: 'HIGH',
                  })
                }
                className="self-start mt-1.5 text-[11px] font-medium text-secondary hover:text-primary inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-hover"
              >
                <Plus className="w-3 h-3" />
                <span>Add in then</span>
              </button>
            </div>

            <div className="py-1 text-[11px] font-bold text-white pl-1">else</div>

            <div
              onDragOver={(e) => {
                if (!isDraggingActive) return;
                e.preventDefault();
                e.stopPropagation();
                setBranchHover('else');
              }}
              onDragLeave={() => setBranchHover(null)}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setBranchHover(null);
                onDropIntoBranch(block.id, 'else', isFloating);
              }}
              className={`relative rounded-l-md pt-2 pb-1.5 pl-2 pr-1.5 flex flex-col border-l border-y ${
                branchHover === 'else' ? 'ring-2 ring-yellow-300' : ''
              }`}
              style={{
                backgroundColor: 'var(--bg-stage)',
                borderColor: palette.border,
              }}
            >
              <div className="sb-mouth-tab" style={{ backgroundColor: palette.color }} />
              {block.elseBody.length === 0 ? (
                <div className="text-[11px] text-muted py-1 px-2">Drop blocks for else</div>
              ) : (
                block.elseBody.map((child, idx) => {
                  const childHasActive = Boolean(
                    !isFloating && activeBlockId && containsBlockId(child, activeBlockId)
                  );
                  return (
                    <PuzzleBlock
                      key={child.id}
                      block={child}
                      isFloating={isFloating}
                      activeBlockId={childHasActive ? activeBlockId : null}
                      activeBadgeText={childHasActive ? activeBadgeText : null}
                      isDraggingActive={isDraggingActive}
                      onStartDragExisting={onStartDragExisting}
                      onDropAfter={onDropAfter}
                      onDropIntoBranch={onDropIntoBranch}
                      onUpdate={onUpdate}
                      onMutate={onMutate}
                      onDetachToCanvas={onDetachToCanvas}
                      onAttachToLoop={onAttachToLoop}
                      onJumpToBlock={onJumpToBlock}
                      onAddNested={onAddNested}
                      isFirst={idx === 0}
                      isLast={idx === block.elseBody.length - 1}
                    />
                  );
                })
              )}
              <button
                type="button"
                onClick={() =>
                  onAddNested(block.id, 'else', {
                    id: createUniqueBlockId('dw'),
                    kind: 'digitalWrite',
                    pin: '13',
                    value: 'LOW',
                  })
                }
                className="self-start mt-1.5 text-[11px] font-medium text-secondary hover:text-primary inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-hover"
              >
                <Plus className="w-3 h-3" />
                <span>Add in else</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Crisp Snap Insertion Preview Bar */}
      {dropHover && (
        <div
          aria-hidden="true"
          className="h-1.5 my-1 rounded-full bg-amber-400 shadow-sm pointer-events-none"
        />
      )}
    </div>
  );
});

export const BlockEditor: React.FC = React.memo(function BlockEditor() {
  const board = useCircuitStore((s) => s.board);
  const program = useCircuitStore((s) => s.program);
  const floatingStacks = useCircuitStore((s) => s.floatingStacks);
  const viewMode = useCircuitStore((s) => s.viewMode);
  const traceSteps = useCircuitStore((s) => s.trace.steps);
  const activeBlockId = useCircuitStore((s) => s.trace.steps[s.stepIndex]?.blockId ?? null);
  const activeStepDuration = useCircuitStore((s) => s.trace.steps[s.stepIndex]?.durationUs ?? null);
  const activeStepIdx = useCircuitStore((s) => s.stepIndex);

  const [activeCat, setActiveCat] = useState<ToolboxCatId>('pins');
  const [flyoutOpen, setFlyoutOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [clickTarget, setClickTarget] = useState<ClickTargetMode>('loop');
  const [dragging, setDragging] = useState<DragPayload | null>(null);
  const [trashHot, setTrashHot] = useState(false);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<DragPayload | null>(null);
  draggingRef.current = dragging;

  const activeBadgeText =
    activeBlockId && activeStepDuration !== null
      ? `#${activeStepIdx + 1} · ${formatDurationUs(activeStepDuration)}`
      : null;

  const firstStepByBlockId = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < traceSteps.length; i++) {
      const id = traceSteps[i].blockId;
      if (id && !map.has(id)) map.set(id, traceSteps[i].index);
    }
    return map;
  }, [traceSteps]);

  const firstStepMapRef = useRef(firstStepByBlockId);
  firstStepMapRef.current = firstStepByBlockId;

  const visibleCategories = useMemo(
    () => TOOLBOX_CATEGORIES.filter((c) => c.boards.includes(board)),
    [board]
  );

  const coreCategories = useMemo(
    () => visibleCategories.filter((c) => c.group === 'core'),
    [visibleCategories]
  );
  const hardwareCategories = useMemo(
    () => visibleCategories.filter((c) => c.group === 'hardware'),
    [visibleCategories]
  );

  useEffect(() => {
    if (!visibleCategories.some((c) => c.id === activeCat)) {
      setActiveCat('pins');
    }
  }, [board, activeCat, visibleCategories]);

  const trimmedSearch = searchQuery.trim().toLowerCase();

  const flyoutItems = useMemo(() => {
    if (trimmedSearch) {
      return PALETTE_ITEMS.filter(
        (item) => item.boards.includes(board) && item.searchText.includes(trimmedSearch)
      );
    }
    return PALETTE_ITEMS.filter(
      (item) => item.category === activeCat && item.boards.includes(board)
    );
  }, [activeCat, board, trimmedSearch]);

  const activeCategorySpec =
    visibleCategories.find((c) => c.id === activeCat) ?? visibleCategories[0];

  const resolveDraggedBlocks = useCallback(
    (
      prevProgram: BlockProgram,
      prevFloating: FloatingBlockStack[]
    ): { blocks: ProgramBlock[]; program: BlockProgram; floatingStacks: FloatingBlockStack[] } => {
      const currentDrag = draggingRef.current;
      if (!currentDrag) return { blocks: [], program: prevProgram, floatingStacks: prevFloating };
      if (currentDrag.kind === 'template') {
        const tmpl = PALETTE_BY_ID.get(currentDrag.id);
        return {
          blocks: tmpl ? [tmpl.create()] : [],
          program: prevProgram,
          floatingStacks: prevFloating,
        };
      }
      if (currentDrag.isFloating) {
        const res = extractFromFloatingStacks(prevFloating, currentDrag.id);
        return {
          blocks: res.extractedBlocks,
          program: prevProgram,
          floatingStacks: res.stacks,
        };
      }
      const g = extractBlockById(prevProgram.globals, currentDrag.id);
      if (g.extracted) {
        return {
          blocks: [g.extracted],
          program: { ...prevProgram, globals: g.list },
          floatingStacks: prevFloating,
        };
      }
      const s = extractBlockById(prevProgram.setup, currentDrag.id);
      if (s.extracted) {
        return {
          blocks: [s.extracted],
          program: { ...prevProgram, setup: s.list },
          floatingStacks: prevFloating,
        };
      }
      const l = extractBlockById(prevProgram.loop, currentDrag.id);
      if (l.extracted) {
        return {
          blocks: [l.extracted],
          program: { ...prevProgram, loop: l.list },
          floatingStacks: prevFloating,
        };
      }
      return { blocks: [], program: prevProgram, floatingStacks: prevFloating };
    },
    []
  );

  const handleAppendTemplate = useCallback(
    (item: PaletteItem) => {
      const created = item.create();
      if (clickTarget === 'free') {
        useCircuitStore.getState().updateWorkspace((prev) => {
          const idx = prev.floatingStacks.length;
          const visibleW = canvasRef.current?.clientWidth ?? 440;
          const spawnRight = visibleW >= 660;
          const x = spawnRight ? 360 + (idx % 2) * 32 : 28 + (idx % 2) * 18;
          const y = spawnRight ? 28 + (idx % 6) * 56 : 290 + idx * 54;
          const nextStack: FloatingBlockStack = {
            id: createUniqueBlockId('fstack'),
            x,
            y,
            blocks: [created],
          };
          return {
            ...prev,
            floatingStacks: [...prev.floatingStacks, nextStack],
          };
        });
        return;
      }
      const dest: SectionKey =
        clickTarget === 'setup' ? 'setup' : item.defaultSection === 'setup' ? 'setup' : 'loop';
      useCircuitStore.getState().updateProgram((prev) => ({
        ...prev,
        [dest]: [...prev[dest], created],
      }));
    },
    [clickTarget]
  );

  const handleStartDragExisting = useCallback(
    (id: string, isFloating: boolean, offsetX: number, offsetY: number) => {
      setDragging({ kind: 'existing', id, isFloating, offsetX, offsetY });
    },
    []
  );

  // Drop anywhere on the open 2D dot-grid canvas -> freely place unattached block stack!
  const handleDropOnCanvas = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      const currentDrag = draggingRef.current;
      if (!currentDrag || !canvasRef.current) return;
      e.preventDefault();
      const rect = canvasRef.current.getBoundingClientRect();
      const offsetX = currentDrag.kind === 'existing' ? currentDrag.offsetX : 40;
      const offsetY = currentDrag.kind === 'existing' ? currentDrag.offsetY : 18;
      const x = Math.max(16, Math.round(e.clientX - rect.left + canvasRef.current.scrollLeft - offsetX));
      const y = Math.max(16, Math.round(e.clientY - rect.top + canvasRef.current.scrollTop - offsetY));

      useCircuitStore.getState().updateWorkspace((prev) => {
        const res = resolveDraggedBlocks(prev.program, prev.floatingStacks);
        if (res.blocks.length === 0) return prev;
        const newStack: FloatingBlockStack = {
          id: createUniqueBlockId('fstack'),
          x,
          y,
          blocks: res.blocks,
        };
        return {
          program: res.program,
          floatingStacks: [...res.floatingStacks, newStack],
        };
      });
      setDragging(null);
    },
    [resolveDraggedBlocks]
  );

  const handleDropIntoSection = useCallback(
    (section: SectionKey) => {
      if (!draggingRef.current) return;
      useCircuitStore.getState().updateWorkspace((prev) => {
        const res = resolveDraggedBlocks(prev.program, prev.floatingStacks);
        if (res.blocks.length === 0) return prev;
        return {
          program: {
            ...res.program,
            [section]: [...res.program[section], ...res.blocks],
          },
          floatingStacks: res.floatingStacks,
        };
      });
      setDragging(null);
    },
    [resolveDraggedBlocks]
  );

  const handleDropAfterBlock = useCallback(
    (targetBlockId: string, targetIsFloating: boolean) => {
      const currentDrag = draggingRef.current;
      if (!currentDrag) return;
      if (currentDrag.kind === 'existing' && currentDrag.id === targetBlockId) {
        setDragging(null);
        return;
      }
      useCircuitStore.getState().updateWorkspace((prev) => {
        const res = resolveDraggedBlocks(prev.program, prev.floatingStacks);
        if (res.blocks.length === 0 || res.blocks.some((b) => containsBlockId(b, targetBlockId))) {
          return prev;
        }
        if (targetIsFloating) {
          return {
            program: res.program,
            floatingStacks: res.floatingStacks.map((st) => ({
              ...st,
              blocks: insertAfterBlock(st.blocks, targetBlockId, res.blocks),
            })),
          };
        }
        return {
          program: {
            globals: insertAfterBlock(res.program.globals, targetBlockId, res.blocks),
            setup: insertAfterBlock(res.program.setup, targetBlockId, res.blocks),
            loop: insertAfterBlock(res.program.loop, targetBlockId, res.blocks),
          },
          floatingStacks: res.floatingStacks,
        };
      });
      setDragging(null);
    },
    [resolveDraggedBlocks]
  );

  const handleDropIntoBranch = useCallback(
    (containerId: string, branch: 'body' | 'then' | 'else', targetIsFloating: boolean) => {
      if (!draggingRef.current) return;
      useCircuitStore.getState().updateWorkspace((prev) => {
        const res = resolveDraggedBlocks(prev.program, prev.floatingStacks);
        if (res.blocks.length === 0 || res.blocks.some((b) => containsBlockId(b, containerId))) {
          return prev;
        }
        if (targetIsFloating) {
          return {
            program: res.program,
            floatingStacks: res.floatingStacks.map((st) => ({
              ...st,
              blocks: appendInsideContainer(st.blocks, containerId, branch, res.blocks),
            })),
          };
        }
        return {
          program: {
            globals: appendInsideContainer(res.program.globals, containerId, branch, res.blocks),
            setup: appendInsideContainer(res.program.setup, containerId, branch, res.blocks),
            loop: appendInsideContainer(res.program.loop, containerId, branch, res.blocks),
          },
          floatingStacks: res.floatingStacks,
        };
      });
      setDragging(null);
    },
    [resolveDraggedBlocks]
  );

  const handleDropOnTrash = useCallback(() => {
    const currentDrag = draggingRef.current;
    if (currentDrag?.kind === 'existing') {
      useCircuitStore.getState().updateWorkspace((prev) => {
        const res = resolveDraggedBlocks(prev.program, prev.floatingStacks);
        return { program: res.program, floatingStacks: res.floatingStacks };
      });
    }
    setDragging(null);
    setTrashHot(false);
  }, [resolveDraggedBlocks]);

  const handleUpdateBlock = useCallback((id: string, fn: (b: ProgramBlock) => ProgramBlock) => {
    useCircuitStore.getState().updateWorkspace((prev) => {
      const inFloating = prev.floatingStacks.some((st) =>
        st.blocks.some((b) => containsBlockId(b, id))
      );
      if (inFloating) {
        return {
          ...prev,
          floatingStacks: prev.floatingStacks.map((st) => ({
            ...st,
            blocks: updateBlockInList(st.blocks, id, fn),
          })),
        };
      }
      return {
        ...prev,
        program: {
          globals: updateBlockInList(prev.program.globals, id, fn),
          setup: updateBlockInList(prev.program.setup, id, fn),
          loop: updateBlockInList(prev.program.loop, id, fn),
        },
      };
    });
  }, []);

  const handleMutateBlock = useCallback(
    (id: string, action: 'delete' | 'up' | 'down' | 'duplicate') => {
      useCircuitStore.getState().updateWorkspace((prev) => {
        const inFloating = prev.floatingStacks.some((st) =>
          st.blocks.some((b) => containsBlockId(b, id))
        );
        if (inFloating) {
          const nextStacks = prev.floatingStacks
            .map((st) => ({ ...st, blocks: mutateBlockList(st.blocks, id, action) }))
            .filter((st) => st.blocks.length > 0);
          return { ...prev, floatingStacks: nextStacks };
        }
        return {
          ...prev,
          program: {
            globals: mutateBlockList(prev.program.globals, id, action),
            setup: mutateBlockList(prev.program.setup, id, action),
            loop: mutateBlockList(prev.program.loop, id, action),
          },
        };
      });
    },
    []
  );

  const handleDetachToCanvas = useCallback((id: string) => {
    useCircuitStore.getState().updateWorkspace((prev) => {
      let extracted: ProgramBlock | null = null;
      let nextProg = prev.program;
      const g = extractBlockById(prev.program.globals, id);
      if (g.extracted) {
        extracted = g.extracted;
        nextProg = { ...prev.program, globals: g.list };
      } else {
        const s = extractBlockById(prev.program.setup, id);
        if (s.extracted) {
          extracted = s.extracted;
          nextProg = { ...prev.program, setup: s.list };
        } else {
          const l = extractBlockById(prev.program.loop, id);
          if (l.extracted) {
            extracted = l.extracted;
            nextProg = { ...prev.program, loop: l.list };
          }
        }
      }
      if (!extracted) return prev;
      const idx = prev.floatingStacks.length;
      const visibleW = canvasRef.current?.clientWidth ?? 440;
      const spawnRight = visibleW >= 660;
      const x = spawnRight ? 360 + (idx % 2) * 32 : 28 + (idx % 2) * 18;
      const y = spawnRight ? 28 + (idx % 6) * 56 : 290 + idx * 54;
      return {
        program: nextProg,
        floatingStacks: [
          ...prev.floatingStacks,
          { id: createUniqueBlockId('fstack'), x, y, blocks: [extracted] },
        ],
      };
    });
  }, []);

  const handleAttachToLoop = useCallback((id: string) => {
    useCircuitStore.getState().updateWorkspace((prev) => {
      const res = extractFromFloatingStacks(prev.floatingStacks, id);
      if (res.extractedBlocks.length === 0) return prev;
      return {
        program: {
          ...prev.program,
          loop: [...prev.program.loop, ...res.extractedBlocks],
        },
        floatingStacks: res.stacks,
      };
    });
  }, []);

  const handleAddNested = useCallback(
    (containerId: string, branch: 'body' | 'then' | 'else', newBlock: ProgramBlock) => {
      useCircuitStore.getState().updateWorkspace((prev) => {
        const inFloating = prev.floatingStacks.some((st) =>
          st.blocks.some((b) => containsBlockId(b, containerId))
        );
        if (inFloating) {
          return {
            ...prev,
            floatingStacks: prev.floatingStacks.map((st) => ({
              ...st,
              blocks: appendInsideContainer(st.blocks, containerId, branch, [newBlock]),
            })),
          };
        }
        return {
          ...prev,
          program: {
            globals: appendInsideContainer(prev.program.globals, containerId, branch, [newBlock]),
            setup: appendInsideContainer(prev.program.setup, containerId, branch, [newBlock]),
            loop: appendInsideContainer(prev.program.loop, containerId, branch, [newBlock]),
          },
        };
      });
    },
    []
  );

  const handleJumpToBlock = useCallback((blockId: string) => {
    const stepIdx = firstStepMapRef.current.get(blockId);
    if (stepIdx !== undefined) {
      const st = useCircuitStore.getState();
      st.setPlaying(false);
      st.setStepIndex(stepIdx);
    }
  }, []);

  const compactFlyout = viewMode === 'split';
  const isDraggingActive = dragging !== null;

  return (
    <div
      className="h-full flex min-h-0 overflow-hidden bg-panel pane-contain"
      onDragEnd={() => {
        setDragging(null);
        setTrashHot(false);
      }}
    >
      <datalist id="el-led-channels">
        {ELECTROLAB_LED_CHANNELS.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      {/* Column 1: HelloBlocks 2-Group Category Rail (Solid Core + Outlined Hardware) */}
      <nav
        aria-label="Block categories"
        className="w-[122px] shrink-0 bg-elevated border-r border-subtle flex flex-col py-1.5 overflow-y-auto select-none"
      >
        <div className="px-2 pb-1.5 mb-1 border-b border-subtle flex items-center justify-between">
          <span className="text-[11px] font-semibold text-secondary">Blocks</span>
          <button
            type="button"
            onClick={() => setFlyoutOpen((v) => !v)}
            aria-label={flyoutOpen ? 'Collapse block drawer' : 'Expand block drawer'}
            title={flyoutOpen ? 'Hide block tray' : 'Show block tray'}
            className="p-1 rounded text-muted hover:text-primary hover:bg-hover"
          >
            {flyoutOpen ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex flex-col gap-0.5 px-1.5">
          {coreCategories.map((cat) => {
            const selected = !trimmedSearch && activeCat === cat.id && flyoutOpen;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setSearchQuery('');
                  if (activeCat === cat.id && flyoutOpen) {
                    setFlyoutOpen(false);
                  } else {
                    setActiveCat(cat.id);
                    setFlyoutOpen(true);
                  }
                }}
                className={`py-1 px-1.5 rounded flex items-center gap-2 text-[11px] font-medium text-left transition-colors ${
                  selected
                    ? 'bg-panel text-primary font-semibold shadow-sm'
                    : 'text-secondary hover:text-primary hover:bg-hover'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-[4px] shrink-0"
                  style={{ backgroundColor: cat.color }}
                />
                <span className="truncate">{cat.label}</span>
              </button>
            );
          })}
        </div>

        <div className="my-1.5 mx-2 border-t border-subtle" />

        <div className="flex flex-col gap-0.5 px-1.5">
          {hardwareCategories.map((cat) => {
            const selected = !trimmedSearch && activeCat === cat.id && flyoutOpen;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setSearchQuery('');
                  if (activeCat === cat.id && flyoutOpen) {
                    setFlyoutOpen(false);
                  } else {
                    setActiveCat(cat.id);
                    setFlyoutOpen(true);
                  }
                }}
                className={`py-1 px-1.5 rounded flex items-center gap-2 text-[11px] font-medium text-left transition-colors ${
                  selected
                    ? 'bg-panel text-primary font-semibold shadow-sm'
                    : 'text-secondary hover:text-primary hover:bg-hover'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-[4px] shrink-0"
                  style={{
                    border: `2px solid ${cat.color}`,
                    backgroundColor: selected ? cat.color : 'transparent',
                  }}
                />
                <span className="truncate">{cat.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Column 2: HelloBlocks Flyout Drawer with True Top-Notch Preview Blocks */}
      {flyoutOpen && (
        <aside
          aria-label={`${activeCategorySpec.label} blocks drawer`}
          className={`${
            compactFlyout ? 'w-[186px]' : 'w-[224px]'
          } shrink-0 bg-panel border-r border-subtle flex flex-col min-h-0 overflow-hidden select-none`}
        >
          {/* Instant Search */}
          <div className="shrink-0 p-2 border-b border-subtle bg-elevated/40">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-muted absolute left-2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search 55+ blocks..."
                aria-label="Search blocks"
                className="w-full h-7 pl-7 pr-6 rounded bg-panel border border-subtle text-[11px] text-primary placeholder:text-muted focus:border-accent-primary"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear block search"
                  className="absolute right-1.5 p-0.5 text-muted hover:text-primary"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="shrink-0 px-2.5 py-1.5 border-b border-subtle flex items-center justify-between gap-1 text-[11px]">
            <span className="font-semibold text-primary truncate">
              {trimmedSearch ? `Matches (${flyoutItems.length})` : activeCategorySpec.label}
            </span>
            <span className="text-[10px] text-muted whitespace-nowrap">
              Drag freely / click
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2">
            {flyoutItems.length === 0 ? (
              <div className="text-xs text-muted py-4 text-center">
                No blocks match &ldquo;{searchQuery}&rdquo;
              </div>
            ) : (
              flyoutItems.map((item) => {
                const catSpec = CATEGORY_BY_ID.get(item.category) ?? activeCategorySpec;
                return (
                  <div key={item.id} className="flex flex-col gap-1">
                    {!trimmedSearch && item.subheading && (
                      <div className="text-[10.5px] font-semibold text-secondary pt-1 first:pt-0">
                        {item.subheading}
                      </div>
                    )}
                    <button
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'copy';
                        e.dataTransfer.setData('text/plain', item.id);
                        setDragging({ kind: 'template', id: item.id });
                      }}
                      onClick={() => handleAppendTemplate(item)}
                      className="sb-puzzle-wrap w-full text-left text-white text-[11px] font-semibold cursor-grab active:cursor-grabbing hover:opacity-95 transition-opacity"
                    >
                      <div className="sb-puzzle-border" style={{ backgroundColor: catSpec.border }} />
                      <div className="sb-puzzle-fill" style={{ backgroundColor: catSpec.color }} />
                      <div className="relative z-10 px-2.5 py-1.5 flex items-center gap-1 flex-wrap">
                        {item.previewParts.map((part, idx) =>
                          part.slot ? (
                            <span
                              key={idx}
                              className="px-1.5 py-0.5 rounded-[4px] bg-white text-[#171c26] font-code text-[10px] font-semibold leading-tight"
                            >
                              {part.text}
                            </span>
                          ) : (
                            <span key={idx}>{part.text}</span>
                          )
                        )}
                      </div>
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Click Target Mode: Free | setup | loop */}
          <div className="shrink-0 px-2 py-2 border-t border-subtle bg-elevated text-[10.5px] text-secondary flex items-center justify-between gap-1">
            <span className="shrink-0">Add to</span>
            <div className="inline-flex bg-panel border border-subtle rounded p-0.5">
              {(['free', 'setup', 'loop'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={clickTarget === mode}
                  onClick={() => setClickTarget(mode)}
                  className={`h-5 px-1.5 rounded-sm font-code text-[10px] ${
                    clickTarget === mode
                      ? 'bg-control text-primary font-semibold'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  {mode === 'free' ? 'Free' : mode}
                </button>
              ))}
            </div>
          </div>
        </aside>
      )}

      {/* Column 3: 2D Free-Positioning + Interlocking Dot-Grid Workspace Canvas */}
      <div
        ref={canvasRef}
        data-testid="block-canvas"
        onDragOver={(e) => {
          if (!isDraggingActive) return;
          e.preventDefault();
        }}
        onDrop={handleDropOnCanvas}
        className="relative flex-1 min-w-0 min-h-0 overflow-auto workbench-dot-grid"
      >
        <div className="relative min-w-full min-h-[680px] p-5 pl-7 flex flex-col gap-5">
          {/* Global Variables Stack */}
          {program.globals.length > 0 && (
            <section className="w-fit min-w-[280px] max-w-[480px] flex flex-col">
              <div className="sb-hat-wrap">
                <div className="sb-hat-border" style={{ backgroundColor: '#c47b04' }} />
                <div className="sb-hat-fill" style={{ backgroundColor: '#f59e0b' }} />
                <div className="relative z-10 px-4 py-2 text-white text-xs font-bold flex items-center justify-between gap-4">
                  <span>Globals</span>
                  <span className="font-code text-[10px] font-medium text-white/90">
                    {program.globals.length} defined
                  </span>
                </div>
              </div>
              <div className="flex flex-col -mt-[5px]">
                {program.globals.map((block, idx) => {
                  const hasActive = Boolean(activeBlockId && containsBlockId(block, activeBlockId));
                  return (
                    <PuzzleBlock
                      key={block.id}
                      block={block}
                      activeBlockId={hasActive ? activeBlockId : null}
                      activeBadgeText={hasActive ? activeBadgeText : null}
                      isDraggingActive={isDraggingActive}
                      onStartDragExisting={handleStartDragExisting}
                      onDropAfter={handleDropAfterBlock}
                      onDropIntoBranch={handleDropIntoBranch}
                      onUpdate={handleUpdateBlock}
                      onMutate={handleMutateBlock}
                      onDetachToCanvas={handleDetachToCanvas}
                      onJumpToBlock={handleJumpToBlock}
                      onAddNested={handleAddNested}
                      isFirst={idx === 0}
                      isLast={idx === program.globals.length - 1}
                    />
                  );
                })}
              </div>
            </section>
          )}

          {/* Setup Hat Stack */}
          <section
            className="w-fit min-w-[300px] max-w-[480px] flex flex-col"
            onClick={() => setClickTarget('setup')}
            onDragOver={(e) => {
              if (!isDraggingActive) return;
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleDropIntoSection('setup');
            }}
          >
            <div className="sb-hat-wrap cursor-pointer">
              <div className="sb-hat-border" style={{ backgroundColor: '#6da66d' }} />
              <div className="sb-hat-fill" style={{ backgroundColor: '#8ec58e' }} />
              <div className="relative z-10 px-4 py-2 text-white text-xs font-bold flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <Power className="w-3.5 h-3.5 shrink-0" />
                  <span>Setup</span>
                  <span className="font-code text-[11px] font-normal text-white/90">
                    setup()
                  </span>
                </div>
                {clickTarget === 'setup' && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-white">
                    <ChevronRight className="w-3 h-3" />
                    Target
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col -mt-[5px]">
              {program.setup.length === 0 ? (
                <div className="mt-2 px-3 py-2.5 rounded-md border border-dashed border-active bg-panel/85 text-xs text-secondary max-w-[330px]">
                  Drop blocks here for <span className="font-code font-semibold text-primary">setup()</span>, or drop anywhere on the open grid freely.
                </div>
              ) : (
                program.setup.map((block, idx) => {
                  const hasActive = Boolean(activeBlockId && containsBlockId(block, activeBlockId));
                  return (
                    <PuzzleBlock
                      key={block.id}
                      block={block}
                      activeBlockId={hasActive ? activeBlockId : null}
                      activeBadgeText={hasActive ? activeBadgeText : null}
                      isDraggingActive={isDraggingActive}
                      onStartDragExisting={handleStartDragExisting}
                      onDropAfter={handleDropAfterBlock}
                      onDropIntoBranch={handleDropIntoBranch}
                      onUpdate={handleUpdateBlock}
                      onMutate={handleMutateBlock}
                      onDetachToCanvas={handleDetachToCanvas}
                      onJumpToBlock={handleJumpToBlock}
                      onAddNested={handleAddNested}
                      isFirst={idx === 0}
                      isLast={idx === program.setup.length - 1}
                    />
                  );
                })
              )}
            </div>
          </section>

          {/* Loop Hat Stack */}
          <section
            className="w-fit min-w-[300px] max-w-[480px] flex flex-col pb-12"
            onClick={() => setClickTarget('loop')}
            onDragOver={(e) => {
              if (!isDraggingActive) return;
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleDropIntoSection('loop');
            }}
          >
            <div className="sb-hat-wrap cursor-pointer">
              <div className="sb-hat-border" style={{ backgroundColor: '#6da66d' }} />
              <div className="sb-hat-fill" style={{ backgroundColor: '#8ec58e' }} />
              <div className="relative z-10 px-4 py-2 text-white text-xs font-bold flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <Repeat className="w-3.5 h-3.5 shrink-0" />
                  <span>Loop</span>
                  <span className="font-code text-[11px] font-normal text-white/95">
                    loop()
                  </span>
                </div>
                {clickTarget === 'loop' && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-white">
                    <ChevronRight className="w-3 h-3" />
                    Target
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col -mt-[5px]">
              {program.loop.length === 0 ? (
                <div className="mt-2 px-3 py-2.5 rounded-md border border-dashed border-active bg-panel/85 text-xs text-secondary max-w-[330px]">
                  Snap blocks here for <span className="font-code font-semibold text-primary">loop()</span>, or pick <span className="font-semibold text-primary">Select a template</span> above.
                </div>
              ) : (
                program.loop.map((block, idx) => {
                  const hasActive = Boolean(activeBlockId && containsBlockId(block, activeBlockId));
                  return (
                    <PuzzleBlock
                      key={block.id}
                      block={block}
                      activeBlockId={hasActive ? activeBlockId : null}
                      activeBadgeText={hasActive ? activeBadgeText : null}
                      isDraggingActive={isDraggingActive}
                      onStartDragExisting={handleStartDragExisting}
                      onDropAfter={handleDropAfterBlock}
                      onDropIntoBranch={handleDropIntoBranch}
                      onUpdate={handleUpdateBlock}
                      onMutate={handleMutateBlock}
                      onDetachToCanvas={handleDetachToCanvas}
                      onJumpToBlock={handleJumpToBlock}
                      onAddNested={handleAddNested}
                      isFirst={idx === 0}
                      isLast={idx === program.loop.length - 1}
                    />
                  );
                })
              )}
            </div>
          </section>

          {/* Free-Floating Unattached Block Stacks on the 2D Canvas */}
          {floatingStacks.map((stack) => (
            <div
              key={stack.id}
              data-testid="floating-block-stack"
              className="absolute z-10 flex flex-col w-fit max-w-[440px]"
              style={{ left: `${stack.x}px`, top: `${stack.y}px` }}
            >
              {stack.blocks.map((block, idx) => (
                <PuzzleBlock
                  key={block.id}
                  block={block}
                  isFloating
                  activeBlockId={null}
                  activeBadgeText={null}
                  isDraggingActive={isDraggingActive}
                  onStartDragExisting={handleStartDragExisting}
                  onDropAfter={handleDropAfterBlock}
                  onDropIntoBranch={handleDropIntoBranch}
                  onUpdate={handleUpdateBlock}
                  onMutate={handleMutateBlock}
                  onAttachToLoop={handleAttachToLoop}
                  onJumpToBlock={handleJumpToBlock}
                  onAddNested={handleAddNested}
                  isFirst={idx === 0}
                  isLast={idx === stack.blocks.length - 1}
                />
              ))}
            </div>
          ))}
        </div>

        {/* Floating Trash Drop Zone (visible when dragging an existing block) */}
        {dragging?.kind === 'existing' && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setTrashHot(true);
            }}
            onDragLeave={() => setTrashHot(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleDropOnTrash();
            }}
            className={`sticky bottom-3 right-4 ml-auto mr-4 w-fit px-3.5 py-2 rounded-md border text-xs font-semibold inline-flex items-center gap-2 transition-colors z-30 ${
              trashHot
                ? 'bg-accent-danger text-white border-accent-danger'
                : 'bg-panel text-accent-danger border-accent-danger/50 shadow-sm'
            }`}
          >
            <Trash2 className="w-4 h-4" />
            <span>Drop here to delete</span>
          </div>
        )}
      </div>
    </div>
  );
});
