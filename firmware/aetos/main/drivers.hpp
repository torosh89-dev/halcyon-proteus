#pragma once
#include <functional>
#include "canvas.hpp"
#include "hal.hpp"
#include "heart.hpp"
#include "ubx.hpp"

// sensors.cpp
struct MotionSample { double t; aetos::Vec3 accel, gyro; };
bool startMotion(std::function<void(const MotionSample&)> on);     // false if the sensor doesn't answer
void startGps(std::function<void(const aetos::GpsReading&)> on);
double batteryLevel();                                              // 0 to 1, or NaN if nothing is wired

// display.cpp
void startDisplay(); void show(const aetos::Canvas& c); void blankDisplay();

// card.cpp: files on the memory card
bool startCard(); bool cardMounted(); bool cardOk();         // cardOk is false once anything fails to save
bool saveFile(const std::string& name, const std::string& text); bool appendFile(const std::string& name, const std::string& text); std::string loadFile(const std::string& name); bool exists(const std::string& name);
constexpr const char* ROOT = "/sd/";

// audio.cpp: Hal's voice
void startVoice(); void speak(const aetos::Lines& phrases, bool urgent); void hushVoice(); void setVolume(int step); void stopVoice();

// heart.cpp: a heart rate strap or watch, over Bluetooth
bool startHeart(); void stopHeart(); void searchHeart(bool on); void useHeart(const aetos::HeartDevice& d); aetos::HeartNow heartNow();
