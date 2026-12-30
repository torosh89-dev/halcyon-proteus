#pragma once
#include <functional>
#include "canvas.hpp"
#include "nmea.hpp"
#include "radio.hpp"
#include "unit.hpp"

// sensors.cpp
bool startMotion(std::function<void(double t, aetos::Vec3 a)> on);   // false if the sensor doesn't answer
void stopMotion();
void startGps(std::function<void(const hoopoe::Reading&)> on); void gpsPower(bool on);
void startAnalogue(); double batteryVolts();                          // NaN if nothing is wired
int analogueKey();                                                    // 0 none, 1 Lap, 2 Mode

// display.cpp
void startDisplay(); void show(const aetos::Canvas& c); void setScreen(int contrast, bool flip); void sleepDisplay();

// store.cpp: files in the chip's own memory
bool startStore(); bool saveFile(const std::string& name, const std::string& text); bool appendFile(const std::string& name, const std::string& text); std::string loadFile(const std::string& name); void removeFile(const std::string& name); std::vector<std::string> savedRows(); double roomLeft();
constexpr const char* ROOT = "/rows/";

// wifi.cpp: the page a phone opens
void startWifi(); hoopoe::WifiNow wifiNow();
