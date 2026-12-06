import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Input } from '../src/engine/input'
let input:Input
let listeners=new Map<string,Set<(event:any)=>void>>()
const canvas={} as HTMLCanvasElement
function emit(type:string,event:any={}){for(const fn of listeners.get(type)??[])fn(event)}
function key(type:string,code:string){emit(type,{code,repeat:false,target:{matches:()=>false},preventDefault:vi.fn()})}
beforeEach(()=>{listeners=new Map();vi.stubGlobal('window',{addEventListener(type:string,fn:(event:any)=>void){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type)!.add(fn)},removeEventListener(type:string,fn:(event:any)=>void){listeners.get(type)?.delete(fn)}});vi.stubGlobal('document',{pointerLockElement:null});vi.stubGlobal('navigator',{getGamepads:()=>[]});input=new Input(canvas)})
afterEach(()=>{input.dispose();vi.unstubAllGlobals()})
describe('supermarket controls',()=>{
 it('buffers a single E interaction press',()=>{key('keydown','KeyE');key('keyup','KeyE');input.update();expect(input.consume('interact')).toBe(true);expect(input.consume('interact')).toBe(false)})
 it('switches camera with C',()=>{key('keydown','KeyC');key('keyup','KeyC');input.update();expect(input.consume('camera')).toBe(true);expect(input.consume('camera')).toBe(false)})
 it('preserves normalized WASD movement',()=>{key('keydown','KeyW');key('keydown','KeyD');input.update();expect(input.move.x).toBeCloseTo(Math.SQRT1_2);expect(input.move.y).toBeCloseTo(Math.SQRT1_2)})
})
