import React from "react";
import { cn } from "@/lib/utils";

interface AgentVisualizerProps {
  status: "idle" | "listening" | "thinking" | "speaking";
}

export const AgentVisualizer: React.FC<AgentVisualizerProps> = ({ status }) => {
  // Determine overall container scale and opacity based on status
  const getContainerClass = () => {
    switch (status) {
      case "idle": return "scale-90 opacity-40 grayscale-[50%]";
      case "listening": return "scale-100 opacity-80";
      case "thinking": return "scale-105 opacity-90";
      case "speaking": return "scale-110 opacity-100";
    }
  };

  // Dynamically change colors and animation speeds based on status
  const getBlob1Class = () => {
    switch (status) {
      case "idle": return "bg-slate-400";
      case "listening": return "bg-cyan-400 animate-blob";
      case "thinking": return "bg-purple-500 animate-blob [animation-duration:5s]";
      case "speaking": return "bg-pink-500 animate-blob [animation-duration:3s]";
    }
  };

  const getBlob2Class = () => {
    switch (status) {
      case "idle": return "bg-slate-300";
      case "listening": return "bg-blue-400 animate-blob [animation-delay:2s]";
      case "thinking": return "bg-indigo-500 animate-blob [animation-delay:1s] [animation-duration:5s]";
      case "speaking": return "bg-cyan-400 animate-blob [animation-delay:0.5s] [animation-duration:3.5s]";
    }
  };

  const getBlob3Class = () => {
    switch (status) {
      case "idle": return "bg-slate-200";
      case "listening": return "bg-purple-400 animate-blob [animation-delay:4s]";
      case "thinking": return "bg-pink-500 animate-blob [animation-delay:2s] [animation-duration:5s]";
      case "speaking": return "bg-amber-400 animate-blob [animation-delay:1s] [animation-duration:2.5s]";
    }
  };

  return (
    <div className="relative flex flex-col items-center justify-center w-full max-w-[300px] h-64 mx-auto my-8">
      {/* Visualizer Orb */}
      <div className={cn("relative w-40 h-40 transition-all duration-700 ease-in-out flex items-center justify-center", getContainerClass())}>
        
        {/* Core frosted glass layer */}
        <div className="absolute inset-0 bg-white/20 backdrop-blur-xl rounded-full z-10 border border-white/40 shadow-[0_0_40px_rgba(0,0,0,0.05)]" />
        
        {/* Colorful Blurred Blobs Layer */}
        <div className="absolute inset-0 flex items-center justify-center z-0 overflow-visible">
          <div className={cn("absolute top-0 -left-4 w-32 h-32 rounded-full mix-blend-multiply filter blur-2xl opacity-70 transition-colors duration-700", getBlob1Class())} />
          <div className={cn("absolute top-0 -right-4 w-32 h-32 rounded-full mix-blend-multiply filter blur-2xl opacity-70 transition-colors duration-700", getBlob2Class())} />
          <div className={cn("absolute -bottom-8 left-4 w-32 h-32 rounded-full mix-blend-multiply filter blur-2xl opacity-70 transition-colors duration-700", getBlob3Class())} />
        </div>

        {/* Inner core reflection */}
        <div className="absolute w-16 h-16 bg-white/30 rounded-full blur-md z-20" />
      </div>

      {/* Status Text */}
      <div className={cn(
        "mt-10 text-xs font-bold tracking-[0.2em] uppercase transition-all duration-500",
        status === "idle" ? "text-slate-400" : "text-indigo-600"
      )}>
        {status === "idle" && "Ready"}
        {status === "listening" && "Listening..."}
        {status === "thinking" && "Processing..."}
        {status === "speaking" && "Speaking"}
      </div>
    </div>
  );
};